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
    ? (name.endsWith('.json') ? JSON.parse(fs.readFileSync(path.resolve(path.dirname(file), name), 'utf8'))
      : load(resolveLocal(path.resolve(path.dirname(file), name)))) : require(name) })
  return exports
}

const { readingPhase, isConfirmingReason, liveStatus } = load(path.resolve('src/services/liveReading.ts'))
const SignerCard = load(path.resolve('src/components/live/SignerCard.tsx')).default
const { glossLine } = load(path.resolve('src/components/live/SignerCard.tsx'))
const idle = { running: true, signing: false, confirming: false, pendingSigns: 0 }

test('dots: off when not running, hidden while waiting for a hand', () => {
  assert.equal(readingPhase({ ...idle, running: false, signing: true }), 'off')
  assert.equal(readingPhase(idle), 'waiting')
})

test('dots: shown while a segment is open, a sign is confirming, or signs wait for their sentence', () => {
  assert.equal(readingPhase({ ...idle, signing: true }), 'reading')
  assert.equal(readingPhase({ ...idle, confirming: true }), 'reading')
  assert.equal(readingPhase({ ...idle, pendingSigns: 2 }), 'reading')
})

test('confirming comes from the diagnostics decision, not "waiting for new sign"', () => {
  assert.equal(isConfirmingReason('confirming'), true)
  assert.equal(isConfirmingReason('gesture_confirmed_waiting_completion'), true)
  assert.equal(isConfirmingReason('waiting_for_new_sign'), false)
  assert.equal(isConfirmingReason('gesture_accepted_on_confirmation'), false)
  assert.equal(isConfirmingReason(undefined), false)
})

test('the live status says what the recognizer or the mic is doing', () => {
  const base = { handsVisible: false, pendingSigns: 0, staffListening: false, staffHearing: false }
  assert.equal(liveStatus({ ...base, phase: 'off' }), null)
  assert.match(liveStatus({ ...base, phase: 'waiting' }), /Waiting for the signer/)
  assert.match(liveStatus({ ...base, phase: 'waiting', handsVisible: true }), /Hands seen/)
  assert.match(liveStatus({ ...base, phase: 'reading' }), /Reading a sign/)
  assert.match(liveStatus({ ...base, phase: 'reading', pendingSigns: 3 }), /3 so far/)
  assert.match(liveStatus({ ...base, phase: 'reading', staffListening: true, staffHearing: true }), /Hearing staff/)
})

const sentence = { id: 'm', sessionId: 's', source: 'sign', text: 'What is your name?', confidence: 99.2, timestamp: '2026-12-14T00:00:00Z',
  glosses: [{ label: 'IX-2', score: 0.99 }, { label: 'NAME', score: 0.99 }, { label: 'WHAT', score: 0.99 }] }

test('while reading, each sign so far is a bold chip followed by the dots', () => {
  const reading = renderToStaticMarkup(React.createElement(SignerCard, { phase: 'reading', lastSign: sentence, pendingGlosses: ['IX-2', 'COMMUNICATION'] }))
  assert.match(reading, /data-pending/)
  assert.match(reading, /font-extrabold[^>]*>IX-2<\/li>.*font-extrabold[^>]*>COMMUNICATION<\/li>.*data-reading-dots/s)
  assert.doesNotMatch(reading, /What is your name/)
  assert.doesNotMatch(reading, /data-glosses/)
  // No sign yet: the dots alone.
  const first = renderToStaticMarkup(React.createElement(SignerCard, { phase: 'reading' }))
  assert.match(first, /data-reading-dots/)
  assert.doesNotMatch(first, /font-extrabold[^>]*>[A-Z]/)
})

test('once final: the sentence large, its confidence, and its signs as quiet chips', () => {
  const final = renderToStaticMarkup(React.createElement(SignerCard, { phase: 'waiting', lastSign: sentence }))
  assert.doesNotMatch(final, /data-reading-dots/)
  assert.match(final, /What is your name\?/)
  assert.match(final, /High · 99%/)
  assert.match(final, /data-glosses/)
  assert.match(final, /text-text-2[^>]*>IX-2<\/li>/)
  assert.doesNotMatch(final, /opacity-60/)
  assert.equal(glossLine(sentence), 'IX-2 NAME WHAT')
})

test('the final sentence shows in the language it was spoken in', () => {
  const fil = { ...sentence, text: 'Thank you.', spoken: { text: 'Salamat.', language: 'fil' } }
  const html = renderToStaticMarkup(React.createElement(SignerCard, { phase: 'off', lastSign: fil }))
  assert.match(html, /Salamat\./)
  assert.doesNotMatch(html, /Thank you/)
})

test('the wave respects reduced motion', () => {
  const css = fs.readFileSync(path.resolve('src/styles/globals.css'), 'utf8')
  const block = css.slice(css.indexOf('@keyframes reading-wave'))
  assert.match(block, /prefers-reduced-motion: reduce\)\s*{\s*\.reading-dot\s*{\s*animation-name: reading-fade/)
})
