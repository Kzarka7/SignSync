const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const resolveLocal = base => ['.tsx', '.ts', '/index.ts'].map(ext => base + ext).find(fs.existsSync) ?? base + '.tsx'
function load(file) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  }}).outputText
  vm.runInNewContext(code, { exports, require: name => name.startsWith('.')
    ? load(resolveLocal(path.resolve(path.dirname(file), name))) : require(name) })
  return exports
}

const { pickCaption, CAPTION_HOLD_MS, captionSource, messageForSpoken, messageSpeech, unspokenStaffMessages } = load(path.resolve('src/services/liveCaption.ts'))
const LiveCaption = load(path.resolve('src/components/live/LiveCaption.tsx')).default
const message = (source, text, extra = {}) => ({ id: text, sessionId: 's', source, text, timestamp: '2026-12-11T00:00:00Z', ...extra })

const at = (source, text, ms, extra = {}) => message(source, text, { timestamp: new Date(ms).toISOString(), ...extra })
const T0 = Date.parse('2026-12-14T08:00:00Z')

test('the subtitle shows only finalized messages, never what is being signed or heard', () => {
  // Live input (glosses, a mic transcript) is not a caption input any more: only the last message is.
  const caption = pickCaption({ staffTranscript: 'where does it hurt', signerGlosses: ['HEAD'], lastMessage: message('sign', 'Hello.') })
  assert.equal(caption.speaker, 'signer')
  assert.equal(caption.text, 'Hello.')
  assert.equal(pickCaption({ staffTranscript: 'where', signerGlosses: ['HEAD'] }), null)
})

test('a quick phrase after a finalized signed sentence replaces it (bug: the sentence used to stay)', () => {
  const messages = [at('sign', 'What is your name?', T0), at('phrase', 'Please take a seat', T0 + 3000)]
  const before = pickCaption({ lastMessage: messages[0], now: T0 + 1000 })
  const after = pickCaption({ lastMessage: messages[1], now: T0 + 3100 })
  assert.equal(before.channel, 'signed')
  assert.deepEqual([after.channel, after.speaker, after.text], ['phrase', 'staff', 'Please take a seat'])
})

test('speech-to-text, typed replies and sign after a reply each take over when finalized', () => {
  const spoken = pickCaption({ lastMessage: at('speech', 'Good afternoon', T0 + 2000), now: T0 + 2100 })
  assert.deepEqual([spoken.channel, spoken.text], ['spoken', 'Good afternoon'])
  const typed = pickCaption({ lastMessage: at('speech', 'Since when?', T0 + 4000, { typed: true }), now: T0 + 4100 })
  assert.equal(typed.channel, 'typed')
  const signedBack = pickCaption({ lastMessage: at('sign', 'Yesterday.', T0 + 9000), now: T0 + 9100 })
  assert.deepEqual([signedBack.speaker, signedBack.text], ['signer', 'Yesterday.'])
})

test('the last caption is kept for CAPTION_HOLD_MS, then cleared', () => {
  assert.ok(CAPTION_HOLD_MS >= 10_000 && CAPTION_HOLD_MS <= 15_000)
  const last = at('sign', 'Thank you.', T0)
  assert.equal(pickCaption({ lastMessage: last, now: T0 + CAPTION_HOLD_MS - 1 }).text, 'Thank you.')
  assert.equal(pickCaption({ lastMessage: last, now: T0 + CAPTION_HOLD_MS + 1 }), null)
})

test('the status line replaces the route and shows alone when there is no caption', () => {
  const withCaption = renderToStaticMarkup(React.createElement(LiveCaption, { caption: pickCaption({ lastMessage: message('sign', 'Hello.') }), status: 'Reading a sign…' }))
  assert.match(withCaption, /Reading a sign…/)
  assert.doesNotMatch(withCaption, /shown as text and spoken/)
  const alone = renderToStaticMarkup(React.createElement(LiveCaption, { caption: null, status: 'Waiting for the signer’s hands' }))
  assert.match(alone, /Waiting for the signer’s hands/)
  assert.doesNotMatch(alone, /Captions appear here/)
})

test('otherwise the last message decides who the caption belongs to', () => {
  assert.equal(pickCaption({ lastMessage: message('sign', 'YESTERDAY') }).speaker, 'signer')
  const typed = pickCaption({ lastMessage: message('speech', 'Since when?', { typed: true }), avatarSign: 'WHEN' })
  assert.deepEqual([typed.speaker, typed.channel], ['staff', 'typed'])
  assert.match(typed.route, /Avatar signing WHEN/)
  assert.equal(pickCaption({ lastMessage: message('phrase', 'Please take a seat') }).channel, 'phrase')
  assert.equal(pickCaption({ lastMessage: message('speech', 'Good afternoon') }).channel, 'spoken')
  assert.equal(pickCaption({}), null)
})

test('the caption names the speaker and shows a hint when nobody has talked yet', () => {
  const html = renderToStaticMarkup(React.createElement(LiveCaption, { caption: pickCaption({ lastMessage: message('sign', 'YESTERDAY') }) }))
  assert.match(html, /data-speaker="signer"/)
  assert.match(html, /Signer/)
  assert.match(html, /YESTERDAY/)
  assert.match(renderToStaticMarkup(React.createElement(LiveCaption, { caption: null })), /Captions appear here/)
})

test('a signed sentence is captioned in the language it was spoken in', () => {
  const fil = message('sign', 'Thank you.', { spoken: { text: 'Salamat.', language: 'fil' } })
  assert.equal(pickCaption({ lastMessage: fil }).text, 'Salamat.')
  assert.equal(pickCaption({ lastMessage: message('sign', 'Hello.') }).text, 'Hello.')
})

test('a replay prints its message again and the hold counts from the replay', () => {
  const sign = at('sign', 'Thank you.', T0)
  const phrase = at('phrase', 'Please take a seat', T0 + 1000)
  const replay = { message: sign, at: T0 + 30_000 }
  const source = captionSource(phrase, replay)
  assert.equal(source.message, sign)
  const caption = pickCaption({ lastMessage: source.message, shownAt: source.shownAt, now: T0 + 31_000 })
  assert.equal(caption.text, 'Thank you.')
  assert.equal(pickCaption({ lastMessage: source.message, shownAt: source.shownAt, now: T0 + 30_000 + CAPTION_HOLD_MS + 1 }), null)
  // A newer message after the replay takes over.
  const newer = at('speech', 'Next please', T0 + 32_000)
  assert.equal(captionSource(newer, replay).message, newer)
  assert.equal(captionSource(phrase, null).message, phrase)
})

test('what each message sounds like when read aloud', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(messageSpeech(message('sign', 'Thank you.', { spoken: { text: 'Salamat.', language: 'fil' } }), 'en'))), { text: 'Salamat.', language: 'fil' })
  assert.deepEqual(JSON.parse(JSON.stringify(messageSpeech(message('sign', 'Hello.'), 'fil'))), { text: 'Hello.', language: 'en' })
  assert.deepEqual(JSON.parse(JSON.stringify(messageSpeech(message('speech', 'Saan ka pupunta?'), 'fil'))), { text: 'Saan ka pupunta?', language: 'fil' })
  assert.deepEqual(JSON.parse(JSON.stringify(messageSpeech(message('speech', 'Since when?', { typed: true }), 'en'))), { text: 'Since when?', language: 'en' })
  assert.equal(messageSpeech(message('phrase', 'Thank you', { language: 'en' }), 'fil').language, 'en')
})

test('a voice replay finds the message it belongs to', () => {
  const messages = [message('speech', 'Good afternoon'), message('sign', 'Thank you.', { id: 's1' })]
  assert.equal(messageForSpoken(messages, 'Thank you.', 'en').id, 's1')
  assert.equal(messageForSpoken(messages, 'Something else', 'en'), undefined)
  assert.equal(messageForSpoken(messages, undefined, 'en'), undefined)
})

test('staff speech, typed replies and quick phrases are read aloud once; old and signed messages are not', () => {
  const old = message('speech', 'Earlier', { id: 'old' })
  const seen = new Set([old.id])
  const sign = message('sign', 'Hello.', { id: 'sign' })
  const phrase = message('phrase', 'Please take a seat', { id: 'p' })
  const typed = message('speech', 'Since when?', { id: 't', typed: true })
  assert.deepEqual(unspokenStaffMessages([old, sign, phrase], seen).map(m => m.id), ['p'])
  assert.deepEqual(unspokenStaffMessages([old, sign, phrase, typed], seen).map(m => m.id), ['t'])
  assert.deepEqual(unspokenStaffMessages([old, sign, phrase, typed], seen), [])
})
