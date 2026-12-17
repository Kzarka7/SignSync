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

// Auto-send (owner 2026-12-17): a microphone reply is sent after a pause, and the microphone keeps listening.
test('auto-send delay defaults to 2.5 s, is saved, and rejects bad values', () => {
  const storage = memoryStorage()
  const settings = load('src/services/speech/speechOutputSettings.ts', { localStorage: storage })
  assert.equal(settings.getSpeechOutputSettings().autoSendMs, 2500)
  assert.equal(settings.updateSpeechOutputSettings({ autoSendMs: 0 }).autoSendMs, 0)
  assert.equal(settings.updateSpeechOutputSettings({ autoSendMs: 1234 }).autoSendMs, 2500)
})

test('clear() forgets the words already heard and keeps listening', () => {
  const made = []
  class Recognition { constructor() { made.push(this) } start() {} stop() { this.stopped = true } }
  const source = fs.readFileSync('src/services/speech/speechRecognitionService.ts', 'utf8').replaceAll('import.meta.env', '({})')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const context = { exports: {}, window: { SpeechRecognition: Recognition },
    require: name => name.endsWith('/speechConfidence') ? load('src/services/speech/speechConfidence.ts') : ({}) }
  vm.runInNewContext(code, context)
  const updates = []
  const service = context.exports.createSpeechRecognitionService()
  service.start(update => updates.push(update.text))
  const result = (text, isFinal) => Object.assign([{ transcript: text, confidence: .9 }], { isFinal })
  const results = [result('hello there', true)]
  made[0].onresult({ resultIndex: 0, results })
  service.clear()
  results.push(result('next one', false))
  made[0].onresult({ resultIndex: 1, results })
  same(updates, ['hello there', 'next one'])
  assert.equal(made[0].stopped, undefined, 'still listening')
})
