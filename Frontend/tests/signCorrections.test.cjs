const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

const same = (actual, expected, message) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, message)
const corrections = load('src/services/signCorrections.ts')
const { rankPhrasesByUse } = load('src/services/phraseUsage.ts')

function memoryStorage() {
  const data = new Map()
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) }
}
const record = (messageId, correctedLabel, predictedLabel = 'MOTHER') => ({ messageId, sessionId: 's', predictedLabel, correctedLabel,
  confidence: 81, model: 'lab-signs100-motion-e-v1', recognizedAt: '2026-12-07T01:00:00Z', correctedAt: '2026-12-07T01:00:05Z' })

test('one saved correction per sign; correcting back to the guess removes it', () => {
  const storage = memoryStorage()
  corrections.saveCorrection(record('a', 'FATHER'), storage)
  corrections.saveCorrection(record('b', 'SAD', 'HAPPY'), storage)
  corrections.saveCorrection(record('a', 'PARENTS'), storage)
  same(corrections.getCorrections(storage).map(c => [c.messageId, c.correctedLabel]), [['b', 'SAD'], ['a', 'PARENTS']])
  corrections.saveCorrection(record('a', 'MOTHER'), storage)
  same(corrections.getCorrections(storage).map(c => c.messageId), ['b'])
  corrections.clearCorrections(storage)
  same(corrections.getCorrections(storage), [])
})

test('corrupt or missing storage reads as no corrections', () => {
  const storage = memoryStorage()
  storage.setItem(corrections.SIGN_CORRECTIONS_KEY, '{not json')
  same(corrections.getCorrections(storage), [])
  same(corrections.getCorrections(null), [])
})

test('export carries a schema version and count', () => {
  same(corrections.correctionsExport([record('a', 'FATHER')], 'T'),
    { schemaVersion: 1, exportedAt: 'T', count: 1, corrections: [record('a', 'FATHER')] })
})

test('labels and captions convert both ways', () => {
  assert.equal(corrections.labelToText('THANK_YOU'), 'THANK YOU')
  assert.equal(corrections.textToLabel('THANK YOU'), 'THANK_YOU')
  assert.equal(corrections.textToLabel('IX-1'), 'IX-1')
})

test('applyCorrection only touches the chosen sign message', () => {
  const messages = [
    { id: 'a', sessionId: 's', source: 'sign', text: 'MOTHER', timestamp: 't', confidence: 81 },
    { id: 'b', sessionId: 's', source: 'speech', text: 'hello', timestamp: 't' },
  ]
  const once = corrections.applyCorrection(messages, 'a', 'GOOD_MORNING')
  same(once[0], { id: 'a', sessionId: 's', source: 'sign', text: 'GOOD MORNING', timestamp: 't', confidence: 81, correctedFrom: 'MOTHER' })
  assert.equal(once[1], messages[1])
  same(corrections.applyCorrection(once, 'a', 'FATHER')[0].correctedFrom, 'MOTHER')
  same(corrections.applyCorrection(messages, 'b', 'YES')[1], messages[1])
})

test('quick phrases rank by real use and never invent counts', () => {
  const phrases = [{ id: 'p1', category: 'general', text: 'Thank you' }, { id: 'p2', category: 'general', text: 'I need assistance' },
    { id: 'p3', category: 'medical', text: 'Where does it hurt' }]
  same(rankPhrasesByUse(phrases, []).map(p => [p.id, p.uses]), [['p1', 0], ['p2', 0], ['p3', 0]])
  const sessions = [{ phrasesUsed: ['Where does it hurt', 'thank you '] }, { phrasesUsed: ['Where does it hurt'] }, { phrasesUsed: [] }]
  same(rankPhrasesByUse(phrases, sessions).map(p => [p.id, p.uses]), [['p3', 2], ['p1', 1], ['p2', 0]])
})
