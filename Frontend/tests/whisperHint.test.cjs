// Plan E2: the sign words sent to Whisper with each request, per microphone language.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')
const { signWordList, whisperHint } = load(path.resolve('src/services/speech/whisperHint.ts'))

test('English words are the spoken readings of the sign labels', () => {
  const words = signWordList('en')
  for (const word of ['thank you', 'teacher', 'hello', "don't know", 'I', 'my']) assert.ok(words.includes(word), word)
  assert.ok(!words.some(word => word.includes('_') || word.includes(',')))
  assert.equal(new Set(words).size, words.length)
})

test('Filipino words come from the Filipino readings', () => {
  const words = signWordList('fil')
  for (const word of ['salamat', 'guro', 'kumusta', 'ako']) assert.ok(words.includes(word), word)
  assert.equal(new Set(words).size, words.length, 'shared readings (mabuti, kumusta) appear once')
})

test('the hint fits the server limit once URL-encoded', () => {
  for (const language of ['en', 'fil']) assert.ok(encodeURIComponent(whisperHint(language)).length < 4000, language)
})
