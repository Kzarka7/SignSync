const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

const { replayText } = load('src/services/speech/replayText.ts')
const { signsToSentence } = load('src/services/speech/signSpeech.ts')

test('replay reads signs as a sentence in the output language and other messages as written', () => {
  assert.equal(replayText({ source: 'sign', text: 'THANK YOU' }, 'en'), signsToSentence(['THANK_YOU'], 'en'))
  assert.equal(replayText({ source: 'sign', text: 'THANK YOU' }, 'fil'), signsToSentence(['THANK_YOU'], 'fil'))
  assert.notEqual(replayText({ source: 'sign', text: 'THANK YOU' }, 'en'), '')
  assert.equal(replayText({ source: 'speech', text: ' Where does it hurt? ' }, 'fil'), 'Where does it hurt?')
  assert.equal(replayText({ source: 'phrase', text: 'Thank you' }, 'en'), 'Thank you')
})
