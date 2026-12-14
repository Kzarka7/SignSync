const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

// Correcting one sign of a signed sentence (src/services/signCorrections.ts).

const plain = value => JSON.parse(JSON.stringify(value))
const { applyGlossCorrection, saveCorrection, getCorrections, correctionUnchanged } = load('src/services/signCorrections.ts')

function memoryStorage() {
  const data = new Map()
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) }
}

const sentence = (...glosses) => ({
  id: 'm1', sessionId: 's', source: 'sign', text: 'I want water.', timestamp: '2026-12-14T00:00:00Z', confidence: 80,
  glosses: glosses.map(([label, recognized = label, decodedBy = 'model'], i) => ({ requestId: `r${i}`, label, recognized, score: .9, decodedBy })),
})

test('correcting one sign rebuilds the sentence and marks both the sign and the message', () => {
  const [message] = plain(applyGlossCorrection([sentence(['IX-1'], ['WANT'], ['WATER'])], 'm1', 2, 'MONEY'))
  assert.equal(message.text, 'I want money.')
  assert.equal(message.correctedFrom, 'I want water.')
  assert.deepEqual(message.glosses.map(g => [g.label, g.correctedFrom ?? null]), [['IX-1', null], ['WANT', null], ['MONEY', 'WATER']])
  assert.equal(message.glosses[2].recognized, 'WATER', 'the model output stays')
})

test('a second correction keeps the first originals; correcting back clears the markers', () => {
  let messages = [sentence(['NUMBER'], ['TWO', 'V', 'class'])]
  messages = applyGlossCorrection(messages, 'm1', 1, 'THREE')
  messages = applyGlossCorrection(messages, 'm1', 1, 'FOUR')
  let [message] = plain(messages)
  assert.equal(message.text, 'Number four.')
  assert.equal(message.glosses[1].correctedFrom, 'TWO', 'the reading before any correction')
  assert.equal(message.correctedFrom, 'I want water.')
  ;[message] = plain(applyGlossCorrection(messages, 'm1', 1, 'TWO'))
  assert.equal(message.glosses[1].correctedFrom, undefined)
  assert.equal(message.correctedFrom, undefined)
  assert.equal(message.text, 'I want water.', 'back to the first sentence')
})

test('letters stay joined into a name after a correction', () => {
  const [message] = plain(applyGlossCorrection([sentence(['POSS-1'], ['NAME'], ['V'], ['I'], ['K'])], 'm1', 4, 'C'))
  assert.equal(message.text, 'My name is Vic.')
})

test('other messages and messages without glosses are left alone', () => {
  const other = { ...sentence(['IX-1']), id: 'm2' }
  const old = { id: 'm3', sessionId: 's', source: 'sign', text: 'HELLO', timestamp: '' }
  const result = applyGlossCorrection([other, old], 'm3', 0, 'YES')
  assert.equal(result[0], other)
  assert.equal(result[1], old)
})

test('saved per sign: a decoder error is kept, a correction back to the reading removes it', () => {
  const storage = memoryStorage()
  const base = { sessionId: 's', confidence: 90, model: 'lab-joint-v3-all', recognizedAt: '', correctedAt: '', utteranceId: 'm1', glossIndex: 1 }
  // The model said V, the decoder read TWO, and it really was V: the model was right, the decoder wrong.
  saveCorrection({ ...base, messageId: 'r1', predictedLabel: 'V', reading: 'TWO', decodedBy: 'class', correctedLabel: 'V' }, storage)
  assert.equal(getCorrections(storage).length, 1)
  assert.equal(correctionUnchanged({ predictedLabel: 'V', reading: 'TWO', correctedLabel: 'V' }), false)
  // Another sign of the same sentence is its own record.
  saveCorrection({ ...base, messageId: 'r2', glossIndex: 2, predictedLabel: 'WATER', reading: 'WATER', decodedBy: 'model', correctedLabel: 'MONEY' }, storage)
  assert.equal(getCorrections(storage).length, 2)
  // Back to what the sentence showed: no correction any more.
  saveCorrection({ ...base, messageId: 'r1', predictedLabel: 'V', reading: 'TWO', decodedBy: 'class', correctedLabel: 'TWO' }, storage)
  assert.deepEqual(plain(getCorrections(storage).map(c => c.messageId)), ['r2'])
  // Old one-sign records (no reading) behave as before.
  assert.equal(correctionUnchanged({ predictedLabel: 'HELLO', correctedLabel: 'HELLO' }), true)
})

test('a corrected sentence keeps its subtitle wording in the language it was spoken in', () => {
  const english = { ...sentence(['IX-1'], ['WANT'], ['WATER']), spoken: { text: 'I want water.', language: 'en' } }
  const [fixed] = plain(applyGlossCorrection([english], 'm1', 2, 'MONEY'))
  assert.deepEqual(fixed.spoken, { text: 'I want money.', language: 'en' })
  const filipino = { ...sentence(['IX-1'], ['WANT'], ['WATER']), spoken: { text: 'old', language: 'fil' } }
  const [fil] = plain(applyGlossCorrection([filipino], 'm1', 2, 'MONEY'))
  assert.equal(fil.spoken.language, 'fil')
  assert.notEqual(fil.spoken.text, 'old')
  assert.equal(plain(applyGlossCorrection([sentence(['IX-1'], ['WANT'], ['WATER'])], 'm1', 2, 'MONEY'))[0].spoken, undefined)
})
