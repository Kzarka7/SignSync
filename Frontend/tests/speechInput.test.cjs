const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const load = require('../scripts/loadTypeScript.cjs')
const { hookHarness } = require('./helpers/hookHarness.cjs')

// Values built inside the vm sandbox have that realm's prototypes; compare plain copies.
const same = (actual, expected, message) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, message)

function memoryStorage() {
  const data = new Map()
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) }
}

const { avatarSegments } = load('src/services/avatar/avatarPlaylist.ts')
const glosses = load('src/services/signs/textToGlosses.ts')

test('microphone language defaults to English, is saved, and rejects bad values', () => {
  const storage = memoryStorage()
  const settings = load('src/services/speech/speechOutputSettings.ts', { localStorage: storage })
  assert.equal(settings.getSpeechOutputSettings().inputLanguage, 'en')
  same(settings.SPEECH_INPUT_TAGS, { en: 'en-US', fil: 'fil-PH' })
  const next = settings.updateSpeechOutputSettings({ inputLanguage: 'fil' })
  assert.equal(next.inputLanguage, 'fil')
  assert.equal(next.language, 'en', 'spoken output language is separate')
  assert.equal(JSON.parse(storage.getItem('signsync.speechOutputSettings')).inputLanguage, 'fil')
  storage.setItem('signsync.speechOutputSettings', JSON.stringify({ inputLanguage: 'jp' }))
  assert.equal(settings.getSpeechOutputSettings().inputLanguage, 'en')
})

test('speech recognition starts in the requested language', () => {
  const made = []
  class Recognition { constructor() { made.push(this) } start() {} stop() {} }
  const source = fs.readFileSync('src/services/speech/speechRecognitionService.ts', 'utf8').replaceAll('import.meta.env', '({})')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const context = { exports: {}, window: { SpeechRecognition: Recognition },
    require: name => name.endsWith('/speechConfidence') ? load('src/services/speech/speechConfidence.ts') : ({}) }
  vm.runInNewContext(code, context)
  context.exports.createSpeechRecognitionService().start(() => {})
  context.exports.createSpeechRecognitionService('fil-PH').start(() => {})
  same(made.map(r => r.lang), ['en-US', 'fil-PH'])
})

test('Filipino speech reaches the Filipino gloss rules', () => {
  const labels = text => glosses.textToGlosses(text).map(t => t.kind === 'sign' ? t.label : `${t.kind}:${t.text}`)
  same(labels('Kumusta, ano ang pangalan mo?'), ['HELLO', 'POSS-2', 'NAME', 'WHAT'])
  same(labels('Hindi ko alam'), ['IX-1', 'DONT_KNOW'])
})

test('avatar playlist keeps signs and fingerspelled letters in spoken order', () => {
  const tokens = [
    { kind: 'sign', label: 'POSS-1' }, { kind: 'sign', label: 'NAME' },
    { kind: 'fingerspell', text: 'ANA' },
    { kind: 'word', text: 'triage' },
    { kind: 'sign', label: 'THANK_YOU' },
  ]
  const items = [
    { kind: 'sign', label: 'POSS-1', sign: 0 }, { kind: 'sign', label: 'NAME', sign: 1 },
    { kind: 'letter', label: 'A', token: 2, index: 0 }, { kind: 'letter', label: 'N', token: 2, index: 1 },
    { kind: 'letter', label: 'A', token: 2, index: 2 },
    { kind: 'sign', label: 'THANK_YOU', sign: 2 },
  ]
  // With the 3D avatar and every clip: one chained run, signs and letters together.
  same(avatarSegments(tokens, () => true), [{ kind: 'clips', items }])
  // No 3D avatar: everything on timers.
  same(avatarSegments(tokens), [{ kind: 'timed', items }])
  // A letter with no clip (here N) is timed on its own; nothing else covers it.
  same(avatarSegments(tokens, label => label !== 'N'), [
    { kind: 'clips', items: items.slice(0, 3) },
    { kind: 'timed', items: [items[3]] },
    { kind: 'clips', items: items.slice(4) },
  ])
  same(avatarSegments([{ kind: 'word', text: 'x' }], () => true), [])
})

test('every A-Z letter has a clip in the synced avatar manifest', () => {
  const file = 'public/models/avatar/avatar-manifest.json'
  if (!fs.existsSync(file)) return
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
  const { ALPHABET_LABELS } = load('src/services/signs/signCatalog.ts')
  for (const letter of ALPHABET_LABELS) {
    const clip = manifest.clips[letter]
    assert.ok(clip, `no clip for ${letter}`)
    assert.equal(clip.clip, `sign_${letter}`)
    assert.ok(clip.duration > 0 && clip.leadIn != null && clip.leadOut != null, letter)
  }
  // A fingerspelled name maps onto those clips letter by letter.
  const items = avatarSegments([{ kind: 'fingerspell', text: 'JOEM' }], label => label in manifest.clips)
  same(items.map(s => s.kind), ['clips'])
  same(items[0].items.map(i => i.label), ['J', 'O', 'E', 'M'])
})

function rendererHarness(tokens) {
  let now = 0, nextId = 0
  const pending = new Map()
  const timers = {
    setTimeout: (fn, ms) => { const id = ++nextId; pending.set(id, { fn, at: now + ms }); return id },
    clearTimeout: id => pending.delete(id),
  }
  const advance = ms => {
    const end = now + ms
    for (;;) {
      const due = [...pending].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
      if (!due) break
      pending.delete(due[0]); now = due[1].at; due[1].fn()
    }
    now = end
  }
  const signs = tokens.flatMap(t => t.kind === 'sign' ? [t.label] : [])
  const harness = hookHarness('src/hooks/useAvatarRenderer.ts', 'useAvatarRenderer', name => {
    if (name.endsWith('/avatarRenderService')) return { createAvatarRenderService: () => ({
      renderSpeech: async text => ({ caption: text, signGlossSequence: signs, tokens }),
    }) }
    if (name.endsWith('/avatarPlaylist')) return load('src/services/avatar/avatarPlaylist.ts')
    if (name.endsWith('/avatarQueue')) return load('src/services/avatar/avatarQueue.ts')
    if (name.endsWith('/appSettingsStore')) return { useAppSettings: { getState: () => ({ avatarSpeed: 1 }) } }
    if (name.endsWith('/appPreferences')) return { AVATAR_SPEED_OPTIONS: [0.75, 1, 1.25] }
    throw Error(name)
  }, () => [], timers)
  return { harness, advance }
}

function fakeEngine(has) {
  const played = []
  const engine = {
    stops: 0,
    play: (labels, options) => { played.push({ labels: [...labels], options }); options.onSignStart?.(0); return { missing: [] } },
    stop() { engine.stops++ }, setSpeed() {}, has,
  }
  return { engine, played }
}

test('a fingerspelled name plays its letter clips chained with the signs around it', async () => {
  const tokens = [{ kind: 'sign', label: 'NAME' }, { kind: 'fingerspell', text: 'ANA' }, { kind: 'sign', label: 'THANK_YOU' }]
  const { harness } = rendererHarness(tokens)
  let state = harness.render()
  const { engine, played } = fakeEngine(() => true)
  state.bindEngine(engine)
  await state.render('My name is Ana, thank you')
  state = harness.render()
  // One play() call: the player chains every clip through the sidecar leads.
  same(played.map(p => p.labels), [['NAME', 'A', 'N', 'A', 'THANK_YOU']])
  assert.equal(played[0].options.loop, undefined)
  assert.equal(state.current, 0)
  assert.equal(state.letter, null)

  played[0].options.onSignStart(1); state = harness.render()
  same(state.letter, { token: 1, index: 0, char: 'A', clip: true })
  assert.equal(state.current, -1)
  played[0].options.onSignStart(2); state = harness.render()
  same(state.letter, { token: 1, index: 1, char: 'N', clip: true })
  played[0].options.onSignStart(4); state = harness.render()
  assert.equal(state.letter, null)
  assert.equal(state.current, 1, 'THANK_YOU is the second sign')

  played[0].options.onFinished(); state = harness.render()
  assert.equal(state.isPlaying, false)
  assert.equal(state.current, -1)
})

test('a letter with no clip is shown over the resting avatar; the rest still plays clips', async () => {
  const tokens = [{ kind: 'fingerspell', text: 'BÑO' }, { kind: 'sign', label: 'HELLO' }]
  const { harness, advance } = rendererHarness(tokens)
  let state = harness.render()
  const { engine, played } = fakeEngine(label => label !== 'Ñ')
  state.bindEngine(engine)
  await state.render('Bño hello')
  state = harness.render()
  same(played.map(p => p.labels), [['B']])
  same(state.letter, { token: 0, index: 0, char: 'B', clip: true })

  played[0].options.onFinished(); state = harness.render()
  same(state.letter, { token: 0, index: 1, char: 'Ñ', clip: false })
  assert.equal(engine.stops, 1, 'the avatar rests while the letter with no clip shows')
  advance(650); state = harness.render()
  same(played.map(p => p.labels), [['B'], ['O', 'HELLO']])
  same(state.letter, { token: 0, index: 2, char: 'O', clip: true })
})

test('stop cancels a fingerspelling run', async () => {
  const tokens = [{ kind: 'fingerspell', text: 'BO' }, { kind: 'sign', label: 'HELLO' }]
  const { harness, advance } = rendererHarness(tokens)
  let state = harness.render()
  const played = []
  state.bindEngine({ play: (labels, options) => { played.push({ labels: [...labels], options }); return { missing: [] } },
    stop() {}, setSpeed() {}, has: () => true })
  await state.render('Bo hello')
  same(played.map(p => p.labels), [['B', 'O', 'HELLO']])
  played[0].options.onSignStart(1)
  state = harness.render()
  same(state.letter, { token: 0, index: 1, char: 'O', clip: true })
  state.stop()
  state = harness.render()
  played[0].options.onFinished() // late callback from the stopped run
  advance(5000)
  state = harness.render()
  assert.equal(played.length, 1, 'stopped run does not continue')
  assert.equal(state.isPlaying, false)
  assert.equal(state.letter, null)
})

test('without the 3D avatar, signs show as cards and letters on timers', async () => {
  const tokens = [{ kind: 'sign', label: 'HELLO' }, { kind: 'fingerspell', text: 'JO' }]
  const { harness, advance } = rendererHarness(tokens)
  let state = harness.render()
  await state.render('Hello Jo')
  state = harness.render()
  assert.equal(state.current, 0)
  advance(1200); state = harness.render()
  same(state.letter, { token: 1, index: 0, char: 'J', clip: false })
  advance(650 * 2); state = harness.render()
  assert.equal(state.isPlaying, false)
  state.replay()
  state = harness.render()
  assert.equal(state.current, 0, 'replay starts again from the first sign')
})

// Auto-send (owner 2026-12-17): a microphone reply is sent after a pause, and the microphone turns off.
test('auto-send delay defaults to 2.5 s, is saved, and rejects bad values', () => {
  const storage = memoryStorage()
  const settings = load('src/services/speech/speechOutputSettings.ts', { localStorage: storage })
  assert.equal(settings.getSpeechOutputSettings().autoSendMs, 2500)
  assert.equal(settings.updateSpeechOutputSettings({ autoSendMs: 0 }).autoSendMs, 0)
  assert.equal(settings.updateSpeechOutputSettings({ autoSendMs: 1234 }).autoSendMs, 2500)
})

// Offline speech (owner 2026-12-17): which engine turns the microphone into text.
function loadSpeechEngine(made) {
  const source = fs.readFileSync('src/services/speech/speechEngine.ts', 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const context = { exports: {}, setInterval, clearInterval, Promise,
    require: name => {
      if (name.endsWith('/client')) return { API_BASE_URL: 'http://api' }
      if (name.endsWith('/speechOutputSettings')) return { getSpeechOutputSettings: () => ({ speechEngine: 'auto' }), SPEECH_INPUT_TAGS: { en: 'en-US', fil: 'fil-PH' } }
      if (name.endsWith('/speechRecognitionService')) return { createSpeechRecognitionService: (lang, options) => {
        const service = { lang, options, start(onUpdate, onError) { this.onError = onError }, stop() { this.stopped = true }, pause() {}, resume() {} }
        made.push(service); return service
      } }
      if (name.endsWith('/joinWords')) return load('src/services/speech/joinWords.ts')
      return {}
    } }
  vm.runInNewContext(code, context)
  return context.exports
}

test('auto uses online speech with internet; offline it uses the browser pack, then this PC, else says why', async () => {
  const { chooseEngine } = loadSpeechEngine([])
  const ready = async () => ({ available: true }), missing = async () => ({ available: false, reason: 'faster-whisper is not installed.' })
  const pack = status => async () => status
  same(await chooseEngine('en', { engine: 'auto', online: true, onDevice: pack('available'), server: ready }), { kind: 'online' })
  same(await chooseEngine('en', { engine: 'auto', online: false, onDevice: pack('available'), server: ready }), { kind: 'on-device' })
  same(await chooseEngine('fil', { engine: 'auto', online: false, onDevice: pack('unavailable'), server: ready }), { kind: 'server' })
  same(await chooseEngine('en', { engine: 'whisper', online: true, onDevice: pack('available'), server: ready }), { kind: 'server' }, 'whisper never goes online or on-device')
  same(await chooseEngine('en', { engine: 'whisper', online: true, onDevice: pack('unsupported'), server: missing }), { kind: null, reason: 'faster-whisper is not installed.' })
})

test('an online network failure moves the microphone to the offline engine once', async () => {
  const made = []
  const { AutoSpeechRecognitionService } = loadSpeechEngine(made)
  const choices = []
  const choose = async (language, options = {}) => { choices.push(options.online); return { kind: options.online === false ? 'on-device' : 'online' } }
  const errors = []
  const service = new AutoSpeechRecognitionService('en', choose)
  service.start(() => {}, message => errors.push(message))
  await new Promise(resolve => setTimeout(resolve, 0))
  made[0].onError('Speech recognition error: network')
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(made[0].stopped, true)
  assert.equal(made[1].options.processLocally, true)
  same(errors, [], 'the fallback is silent')
  made[1].onError('Speech recognition error: network')
  same(errors, ['Speech recognition error: network'], 'no second fallback')
})

// Echo guard (plan E7): SignSync's own voice must never become a reply.
test('browser speech: words heard while paused stay out, even when the engine finalizes them after resume', () => {
  let recognition
  class Recognition { constructor() { recognition = this } start() {} stop() {} }
  const source = fs.readFileSync('src/services/speech/speechRecognitionService.ts', 'utf8').replaceAll('import.meta.env', '({})')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const context = { exports: {}, window: { SpeechRecognition: Recognition },
    require: name => name.endsWith('/speechConfidence') ? load('src/services/speech/speechConfidence.ts') : ({}) }
  vm.runInNewContext(code, context)
  const service = context.exports.createSpeechRecognitionService()
  const texts = []
  service.start(update => texts.push(update.text))
  const result = (transcript, isFinal) => Object.assign([{ transcript, confidence: .9 }], { isFinal })
  const fire = (resultIndex, results) => recognition.onresult({ resultIndex, results })
  fire(0, [result('please wait', true)])
  service.pause()
  fire(1, [result('please wait', true), result('I am', false)]) // SignSync speaking
  service.resume()
  fire(1, [result('please wait', true), result('I am sick', true)]) // the echo, finalized late
  fire(2, [result('please wait', true), result('I am sick', true), result('here', true)])
  same(texts, ['please wait', 'please wait', 'please wait here'])
  // A restarted engine counts from zero again, so nothing new is skipped.
  recognition.onend()
  fire(0, [result('thank you', true)])
  assert.equal(texts.at(-1), 'please wait here thank you')
})

test('Whisper: a pause before the microphone opens still keeps SignSync\'s voice out of the recording', async () => {
  const calls = []
  class MediaRecorder {
    constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm' }
    start() { this.state = 'recording'; calls.push('start') }
    pause() { this.state = 'paused'; calls.push('pause') }
    resume() { this.state = 'recording'; calls.push('resume') }
    stop() { this.state = 'inactive' }
  }
  let openMic
  const source = fs.readFileSync('src/services/speech/speechEngine.ts', 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const context = { exports: {}, setInterval, clearInterval, Promise, MediaRecorder,
    navigator: { mediaDevices: { getUserMedia: () => new Promise(resolve => { openMic = resolve }) } },
    require: name => name.endsWith('/client') ? { API_BASE_URL: 'http://api' }
      : name.endsWith('/whisperHint') ? { whisperHint: language => language === 'en' ? 'thank you, teacher' : '' } : {} }
  vm.runInNewContext(code, context)
  const service = new context.exports.ServerSpeechRecognitionService('en')
  service.start(() => {})
  service.pause() // SignSync starts speaking before the browser has opened the microphone
  openMic({ getTracks: () => [] })
  await new Promise(resolve => setImmediate(resolve))
  same(calls, ['start', 'pause'])
  service.resume()
  same(calls, ['start', 'pause', 'resume'])
  service.stop()
})

// Plan F3: each spoken message records the engine that heard it, and for Whisper the model behind the sent text.
test('the microphone service reports which engine and Whisper model produced the text', async () => {
  const made = []
  const { AutoSpeechRecognitionService } = loadSpeechEngine(made)
  const online = new AutoSpeechRecognitionService('en', async () => ({ kind: 'online' }))
  assert.equal(online.engineUsed(), null, 'nothing chosen before start')
  online.start(() => {})
  await new Promise(resolve => setTimeout(resolve, 0))
  same(online.engineUsed(), { kind: 'browser-online' })
  const onDevice = new AutoSpeechRecognitionService('en', async () => ({ kind: 'on-device' }))
  onDevice.start(() => {})
  await new Promise(resolve => setTimeout(resolve, 0))
  same(onDevice.engineUsed(), { kind: 'browser-on-device' })

  class MediaRecorder {
    constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm' }
    start() { this.state = 'recording'; this.ondataavailable({ data: { size: 3 } }) }
    stop() { this.state = 'inactive'; this.listeners?.forEach(fn => fn()) }
    addEventListener(_name, fn) { (this.listeners ??= []).push(fn) }
  }
  const answers = [{ text: 'good morning', model: 'base' }, { text: 'Good morning.', model: 'small' }]
  const source = fs.readFileSync('src/services/speech/speechEngine.ts', 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const context = { exports: {}, setInterval: () => 1, clearInterval() {}, setTimeout, Promise, MediaRecorder, Blob,
    fetch: async url => { urls.push(url); return { ok: true, json: async () => answers.shift() } },
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } },
    require: name => name.endsWith('/client') ? { API_BASE_URL: 'http://api' }
      : name.endsWith('/whisperHint') ? { whisperHint: language => language === 'en' ? 'thank you, teacher' : '' } : {} }
  const urls = []
  vm.runInNewContext(code, context)
  const whisper = new context.exports.ServerSpeechRecognitionService('en')
  whisper.start(() => {})
  await new Promise(resolve => setImmediate(resolve))
  await whisper.send(() => {})
  assert.equal(whisper.model, 'base', 'live words come from the live model')
  assert.match(urls[0], /&hint=thank%20you%2C%20teacher$/, 'the sign words go with each request (plan E2)')
  same(await whisper.finish(), { text: 'Good morning.', isFinal: true, confidence: null })
  assert.equal(whisper.model, 'small', 'the sent text came from the final pass')
  const auto = new context.exports.AutoSpeechRecognitionService('en', async () => ({ kind: 'server' }))
  auto.kind = 'server'
  auto.inner = whisper
  same(auto.engineUsed(), { kind: 'whisper', model: 'small' })
})

test('plan E6: a reply arriving mid-signing waits, then plays; the sentence follows the playing reply', async () => {
  const { harness } = rendererHarness([{ kind: 'sign', label: 'HELLO' }])
  let state = harness.render()
  const { engine, played } = fakeEngine(() => true)
  state.bindEngine(engine)
  await state.render('Hello')
  assert.equal(await state.render('Hello again'), null, 'waits behind the reply being signed')
  state = harness.render()
  assert.equal(played.length, 1, 'the first reply is not cut off')
  assert.equal(state.text, 'Hello')
  assert.equal(state.queued, 1)
  played[0].options.onFinished(); await new Promise(resolve => setImmediate(resolve)); state = harness.render()
  assert.equal(played.length, 2, 'the waiting reply plays when the first is done')
  assert.equal(state.text, 'Hello again')
  assert.equal(state.queued, 0)
  played[1].options.onFinished(); state = harness.render()
  assert.equal(state.isPlaying, false)
})

test('plan E6: a quick phrase pressed twice signs once; stop drops the waiting replies', async () => {
  const { harness } = rendererHarness([{ kind: 'sign', label: 'THANK_YOU' }])
  let state = harness.render()
  const { engine, played } = fakeEngine(() => true)
  state.bindEngine(engine)
  await state.render('Thank you', { phrase: true })
  await state.render('Thank you', { phrase: true })
  await state.render('Please wait', { phrase: true })
  await state.render('Please wait', { phrase: true })
  await state.render('Thank you')
  state = harness.render()
  assert.equal(state.queued, 2, 'the playing and the waiting phrase are not added again; a spoken reply is')
  state.stop(); state = harness.render()
  assert.equal(state.queued, 0)
  played[0].options.onFinished(); await new Promise(resolve => setImmediate(resolve))
  assert.equal(played.length, 1, 'nothing plays after stop')
  await state.render('Thank you', { phrase: true })
  assert.equal(played.length, 2, 'once finished, the same phrase may play again')
})

test('plan E6: queue rule on its own', () => {
  const { enqueueReply } = load('src/services/avatar/avatarQueue.ts')
  const phrase = text => ({ text, phrase: true }), spoken = text => ({ text, phrase: false })
  same(enqueueReply([], phrase('Hi'), phrase('Hi')), [])
  same(enqueueReply([phrase('Hi')], phrase('Hi'), null), [phrase('Hi')])
  same(enqueueReply([], spoken('Hi'), spoken('Hi')), [spoken('Hi')])
  same(enqueueReply([spoken('Hi')], phrase('Hi'), null), [spoken('Hi'), phrase('Hi')])
})
