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

const { signsToSentence, signsToSentenceDetailed, fingerspelledToSentence, FILIPINO } = load('src/services/speech/signSpeech.ts')
const { createSignUtteranceBuffer } = load('src/services/speech/signUtteranceBuffer.ts')
const voices = load('src/services/speech/speechVoices.ts')

// The live 100-sign model's labels (models/candidates/samples_100_signs_motion_e_v1 metadata).
const LIVE_100 = `AGAIN BAD BOY CAN CANT COME COMMUNICATION CORRECT DAY DEAF DONT_KNOW DONT_UNDERSTAND DOWN DRINK EAT EIGHT
FAMILY FAST FATHER FINE FIVE FOUR FRIDAY FRIEND GIRL GO GOOD GOOD_AFTERNOON GOOD_EVENING GOOD_MORNING GRANDFATHER
GRANDMOTHER HAPPY HARD_OF_HEARING HAVE HEARING HELLO HELP HOW KNOW LEARN LEFT MAYBE MONDAY MONEY MOTHER NAME NEED NINE
NO NOT_FINE NUMBER ONE PERSON PLEASE RIGHT ROOM SAD SATURDAY SCHOOL SEVEN SICK SIGN SIX SLOW SORRY STAY STOP STUDENT
SUNDAY TEACHER TEN THANK_YOU THREE THURSDAY TIRED TODAY TOMORROW TUESDAY TWO UNDERSTAND UP WAIT WANT WATER
WAVE_GREETING WEDNESDAY WEEK WELCOME WHAT WHEN WHERE WHICH WHO WHY WITH WITHOUT WRONG YES YESTERDAY`.split(/\s+/)
const PRONOUNS = ['IX-1', 'IX-2', 'IX-3', 'IX-1pl', 'IX-2pl', 'IX-3pl', 'POSS-1', 'POSS-2', 'POSS-3', 'POSS-1pl', 'POSS-2pl', 'POSS-3pl']

test('every live sign and pronoun has a Filipino reading', () => {
  assert.equal(LIVE_100.length, 100)
  for (const label of [...LIVE_100, ...PRONOUNS]) assert.ok(FILIPINO[label], label)
})

test('English sentences: curated captions, readable words, questions', () => {
  assert.equal(signsToSentence(['THANK_YOU'], 'en'), 'Thank you.')
  assert.equal(signsToSentence(['IX-1', 'DONT_UNDERSTAND'], 'en'), "I don't understand.")
  assert.equal(signsToSentence(['POSS-2', 'NAME', 'WHAT'], 'en'), 'What is your name?')
  assert.equal(signsToSentence(['REST', 'IDLE'], 'en'), '')
  assert.equal(signsToSentence([], 'en'), '')
})

test('Filipino sentences follow Filipino grammar, word for word when no rule fits', () => {
  assert.equal(signsToSentence(['GOOD_MORNING'], 'fil'), 'Magandang umaga.')
  assert.equal(signsToSentence(['IX-1', 'WANT', 'WATER'], 'fil'), 'Gusto ko ng tubig.')
  assert.equal(signsToSentence(['POSS-2', 'NAME', 'WHAT'], 'fil'), 'Ano ang pangalan mo?')
  assert.equal(signsToSentence(['FAMILY', 'FRIEND'], 'fil'), 'Pamilya kaibigan.')
  // Unknown labels fall back to the English word instead of being dropped.
  assert.equal(signsToSentence(['PIZZA'], 'fil'), 'Pizza.')
})

test('fingerspelled words are said as written', () => {
  assert.equal(fingerspelledToSentence('JOEM'), 'Joem.')
  assert.equal(fingerspelledToSentence('  '), '')
})

test('signs are grouped until the signer pauses or recognition stops', () => {
  let now = 0, nextId = 0
  const pending = new Map()
  const timers = {
    setTimeout: (fn, ms) => { const id = ++nextId; pending.set(id, { fn, at: now + ms }); return id },
    clearTimeout: id => pending.delete(id),
  }
  const advance = ms => {
    now += ms
    for (const [id, timer] of [...pending]) if (timer.at <= now) { pending.delete(id); timer.fn() }
  }
  const flushed = []
  const buffer = createSignUtteranceBuffer(labels => flushed.push(labels), { pauseMs: 1500, timers })
  buffer.add('IX-1'); advance(1000)
  buffer.add('WANT'); advance(1000)
  buffer.add('WATER')
  same(flushed, [])
  advance(1500)
  same(flushed, [['IX-1', 'WANT', 'WATER']])
  buffer.add('THANK_YOU')
  buffer.flush()
  same(flushed.at(-1), ['THANK_YOU'])
  assert.equal(pending.size, 0)
  buffer.flush()
  assert.equal(flushed.length, 2)
  buffer.add('HELLO'); buffer.clear(); advance(5000)
  assert.equal(flushed.length, 2)
})

test('voice picking prefers the language, the saved voice, then natural voices', () => {
  const list = [
    { uri: 'david', name: 'Microsoft David', lang: 'en-US', local: true },
    { uri: 'aria', name: 'Microsoft Aria Online (Natural)', lang: 'en-US', local: false },
    { uri: 'rosa', name: 'Microsoft Rosa Online (Natural)', lang: 'en-PH', local: false },
    { uri: 'angelo', name: 'Microsoft Angelo Online (Natural)', lang: 'fil-PH', local: false },
    { uri: 'tagalog', name: 'Tagalog', lang: 'tl_PH', local: true },
  ]
  assert.equal(voices.pickVoice(list, 'en', null).uri, 'aria')
  assert.equal(voices.pickVoice(list, 'en', 'rosa').uri, 'rosa')
  assert.equal(voices.pickVoice(list, 'en', 'angelo').uri, 'aria', 'saved voice of another language is ignored')
  same(voices.voicesForLanguage(list, 'fil').map(v => v.uri), ['angelo', 'tagalog'])
  assert.equal(voices.pickVoice(list.slice(0, 3), 'fil', null), null)
})

test('long text is split on word boundaries for Chrome', () => {
  const text = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ')
  const chunks = voices.splitForSpeech(text, 50)
  assert.ok(chunks.length > 1)
  assert.ok(chunks.every(chunk => chunk.length <= 50))
  assert.equal(chunks.join(' '), text)
  same(voices.splitForSpeech('   '), [])
})

test('speech output settings default to English and reject bad values', () => {
  const storage = memoryStorage()
  const settings = load('src/services/speech/speechOutputSettings.ts', { localStorage: storage })
  same(settings.getSpeechOutputSettings(), { language: 'en', autoSpeak: true, rate: 1, voiceEn: null, voiceFil: null, inputLanguage: 'en', autoSendMs: 2500, speechEngine: 'auto' })
  const seen = []
  settings.subscribeSpeechOutputSettings(next => seen.push(next.language))
  assert.equal(settings.updateSpeechOutputSettings({ language: 'fil' }).language, 'fil')
  assert.equal(settings.getSpeechOutputSettings().language, 'fil')
  same(seen, ['fil'])
  storage.setItem('signsync.speechOutputSettings', JSON.stringify({ language: 'jp', rate: 3, autoSpeak: 'yes' }))
  same(settings.getSpeechOutputSettings(), { language: 'en', autoSpeak: true, rate: 1, voiceEn: null, voiceFil: null, inputLanguage: 'en', autoSendMs: 2500, speechEngine: 'auto' })
})

function synthesisHarness() {
  const settings = load('src/services/speech/speechOutputSettings.ts', { localStorage: memoryStorage() })
  const calls = []
  let cancels = 0
  const service = {
    isSupported: () => true,
    getVoices: () => [
      { uri: 'aria', name: 'Aria', lang: 'en-US', local: false },
      { uri: 'angelo', name: 'Angelo', lang: 'fil-PH', local: false },
    ],
    onVoicesChanged: () => () => {},
    speak: (text, options) => calls.push({ text, options }),
    cancel: () => { cancels++ },
  }
  const harness = hookHarness('src/hooks/useSpeechSynthesis.ts', 'useSpeechSynthesis', name => {
    if (name.endsWith('/speechSynthesisService')) return { getSpeechSynthesisService: () => service }
    if (name.endsWith('/speechVoices')) return voices
    if (name.endsWith('/speechOutputSettings')) return settings
    if (name.endsWith('/numberDigits')) return load('src/services/speech/numberDigits.ts')
    throw Error(name)
  })
  return { harness, calls, settings, cancels: () => cancels }
}

test('sentences are queued and spoken one at a time with the language voice', () => {
  const { harness, calls, settings } = synthesisHarness()
  let state = harness.render()
  state.speak('Hello.')
  state = harness.render()
  state.speak('Thank you.')
  state = harness.render()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].options.voiceUri, 'aria')
  assert.equal(calls[0].options.lang, 'en-US')
  assert.equal(state.isSpeaking, true)
  assert.equal(state.current.text, 'Hello.')

  calls[0].options.onBoundary(3)
  assert.ok(harness.render().progress > 0)
  calls[0].options.onEnd()
  state = harness.render()
  assert.equal(calls.length, 2)
  assert.equal(state.current.text, 'Thank you.')
  calls[1].options.onEnd()
  state = harness.render()
  assert.equal(state.isSpeaking, false)
  assert.equal(state.lastSpoken.text, 'Thank you.')

  settings.updateSpeechOutputSettings({ language: 'fil' })
  state = harness.render()
  assert.equal(state.settings.language, 'fil')
  state.speak('Salamat.')
  assert.equal(calls[2].options.voiceUri, 'angelo')
  assert.equal(calls[2].options.lang, 'fil-PH')
})

test('replay repeats the last sentence; cancel and unmount stop speech', () => {
  const { harness, calls, cancels } = synthesisHarness()
  let state = harness.render()
  state.speak('Hello.')
  calls[0].options.onEnd()
  state = harness.render()
  state.replay()
  state = harness.render()
  assert.equal(calls.length, 2)
  assert.equal(calls[1].text, 'Hello.')
  assert.equal(state.isSpeaking, true)
  state.speak('Queued.')
  state.cancel()
  state = harness.render()
  assert.equal(state.isSpeaking, false)
  calls[1].options.onEnd() // late end event from the cancelled utterance
  assert.equal(calls.length, 2, 'cancelled queue is not resumed')
  const before = cancels()
  harness.unmount()
  assert.ok(cancels() > before)
})

test('errors are reported and the queue moves on', () => {
  const { harness, calls } = synthesisHarness()
  const state = harness.render()
  state.speak('One.')
  state.speak('Two.')
  calls[0].options.onError('Text-to-speech error: synthesis-failed')
  const next = harness.render()
  assert.equal(next.error, null, 'error clears when the next sentence starts')
  assert.equal(calls.length, 2)
})

test('auto-speak off keeps signs silent', () => {
  const settings = load('src/services/speech/speechOutputSettings.ts', { localStorage: memoryStorage() })
  const spoken = []
  const buffers = []
  const harness = hookHarness('src/hooks/useSignToSpeech.ts', 'useSignToSpeech', name => {
    if (name.endsWith('/signUtteranceBuffer')) return { createSignUtteranceBuffer: onFlush => {
      const buffer = createSignUtteranceBuffer(onFlush, { timers: { setTimeout: () => 0, clearTimeout() {} } })
      buffers.push(buffer); return buffer
    } }
    if (name.endsWith('/signSpeech')) return { signsToSentenceDetailed, fingerspelledToSentence }
    if (name.endsWith('/speechOutputSettings')) return settings
    if (name.endsWith('/numberDigits')) return load('src/services/speech/numberDigits.ts')
    throw Error(name)
  }, () => [text => spoken.push(text)])
  let hook = harness.render()
  hook.addSign('IX-1'); hook.addSign('HAPPY')
  same(harness.render().utterance, { glosses: ['IX-1', 'HAPPY'], sentence: null, source: null }, 'pending signs are shown')
  hook.flushSigns()
  same(spoken, ['I am happy.'])
  same(harness.render().utterance, { glosses: ['IX-1', 'HAPPY'], sentence: 'I am happy.', source: 'grammar' })
  hook.addSign('HELLO')
  hook.speakFingerspelled('ANA')
  same(spoken, ['I am happy.', 'Hello.', 'Ana.'], 'pending signs are said before the word')
  settings.updateSpeechOutputSettings({ autoSpeak: false })
  hook = harness.render()
  hook.addSign('IX-1'); hook.addSign('TIRED'); hook.flushSigns(); hook.speakFingerspelled('ANA')
  assert.equal(spoken.length, 3)
  same(harness.render().utterance.sentence, 'I am tired.', 'the sentence is still shown with auto-speak off')
  assert.equal(buffers.length, 1)
})

test('microphone ignores what it hears while SignSync is speaking', () => {
  let instance
  class Recognition {
    constructor() { instance = this }
    start() {}
    stop() {}
  }
  const source = fs.readFileSync('src/services/speech/speechRecognitionService.ts', 'utf8')
    .replaceAll('import.meta.env', '({})')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const context = { exports: {}, window: { SpeechRecognition: Recognition },
    require: name => name.endsWith('/speechConfidence') ? load('src/services/speech/speechConfidence.ts') : ({}) }
  vm.runInNewContext(code, context)
  const service = context.exports.createSpeechRecognitionService()
  const updates = []
  const confidences = []
  service.start(update => { updates.push(update.text); confidences.push(update.confidence) })
  const results = []
  const hear = (transcript) => {
    results.push({ isFinal: true, 0: { transcript, confidence: 0.8 } })
    instance.onresult({ resultIndex: results.length - 1, results })
  }
  hear('where is')
  service.pause()
  hear('Hello thank you')
  service.resume()
  hear('the room')
  same(updates, ['where is', 'where is the room'])
  same(confidences, [80, 80]) // measured by the browser, passed through with the transcript
})
