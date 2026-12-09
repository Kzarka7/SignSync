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

test('avatar playlist keeps signs and fingerspelled names in spoken order', () => {
  const tokens = [
    { kind: 'sign', label: 'POSS-1' }, { kind: 'sign', label: 'NAME' },
    { kind: 'fingerspell', text: 'ANA' },
    { kind: 'word', text: 'triage' },
    { kind: 'sign', label: 'THANK_YOU' },
  ]
  same(avatarSegments(tokens), [
    { kind: 'signs', labels: ['POSS-1', 'NAME'], offset: 0 },
    { kind: 'letters', letters: ['A', 'N', 'A'], token: 2 },
    { kind: 'signs', labels: ['THANK_YOU'], offset: 2 },
  ])
  same(avatarSegments([{ kind: 'word', text: 'x' }]), [])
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

test('without letter animations, a name is shown letter by letter between signs', async () => {
  const tokens = [{ kind: 'sign', label: 'NAME' }, { kind: 'fingerspell', text: 'ANA' }, { kind: 'sign', label: 'THANK_YOU' }]
  const { harness, advance } = rendererHarness(tokens)
  let state = harness.render()
  // A 3D engine that has sign clips but no letter clips.
  const played = []
  const engine = {
    play: (labels, options) => { played.push({ labels: [...labels], options }); options.onSignStart?.(0); return { missing: [] } },
    stop() {}, setSpeed() {}, has: label => label.length > 1,
  }
  state.bindEngine(engine)
  await state.render('My name is Ana, thank you')
  state = harness.render()
  same(played.map(p => p.labels), [['NAME']])
  assert.equal(state.current, 0)
  assert.equal(state.isPlaying, true)

  played[0].options.onFinished()
  state = harness.render()
  same(state.letter, { token: 1, index: 0, char: 'A' })
  assert.equal(state.current, -1)
  advance(650); state = harness.render()
  same(state.letter, { token: 1, index: 1, char: 'N' })
  advance(1300); state = harness.render()
  assert.equal(state.letter, null)
  same(played.map(p => p.labels), [['NAME'], ['THANK_YOU']])
  assert.equal(state.current, 1)

  played[1].options.onFinished()
  state = harness.render()
  assert.equal(state.isPlaying, false)
  assert.equal(state.current, -1)
})

test('letter animations are used once the avatar has them; stop cancels the run', async () => {
  const tokens = [{ kind: 'fingerspell', text: 'BO' }, { kind: 'sign', label: 'HELLO' }]
  const { harness, advance } = rendererHarness(tokens)
  let state = harness.render()
  const played = []
  state.bindEngine({ play: (labels, options) => { played.push({ labels: [...labels], options }); return { missing: [] } },
    stop() {}, setSpeed() {}, has: () => true })
  await state.render('Bo hello')
  same(played.map(p => p.labels), [['B', 'O']])
  played[0].options.onSignStart(1)
  state = harness.render()
  same(state.letter, { token: 0, index: 1, char: 'O' })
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
  same(state.letter, { token: 1, index: 0, char: 'J' })
  advance(650 * 2); state = harness.render()
  assert.equal(state.isPlaying, false)
  state.replay()
  state = harness.render()
  assert.equal(state.current, 0, 'replay starts again from the first sign')
})
