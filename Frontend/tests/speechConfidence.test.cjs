const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')
const { averageSpeechConfidence } = load('src/services/speech/speechConfidence.ts')

test('speech confidence averages real 0-1 scores and ignores unknown ones', () => {
  assert.equal(averageSpeechConfidence([0.9, 0.8]), 85)
  assert.equal(averageSpeechConfidence([0.912]), 91.2)
  assert.equal(averageSpeechConfidence([0, 0.7]), 70) // 0 = engine did not report one
  assert.equal(averageSpeechConfidence([0, NaN, 1.5]), null)
  assert.equal(averageSpeechConfidence([]), null)
})

test('no fixed speech scores remain in the app', () => {
  const fs = require('node:fs')
  const source = fs.readFileSync('src/hooks/useTranslationStream.ts', 'utf8')
  assert.ok(!/speechRecognition:\s*\d/.test(source))
  assert.ok(!/translation:\s*\d/.test(source))
})
