// Plan E4 (owner, 2026-12-20): a reply word with no sign is fingerspelled when it is a name or a short word;
// the rest are skipped. And a report counts both, from saved sessions.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')
const { summarize } = require('../scripts/reportUnsignedWords.cjs')

const { textToGlosses, avatarRecord } = load(path.resolve('src/services/signs/textToGlosses.ts'))
const plain = value => JSON.parse(JSON.stringify(value))
const glosses = text => plain(textToGlosses(text).map(t => t.kind === 'sign' ? t.label : t.kind === 'word' ? '~' + t.text : 'fs-' + t.text))

test('short words with no sign are fingerspelled, up to 4 letters', () => {
  assert.deepEqual(glosses('Take the bus or a taxi'), ['~take', 'fs-BUS', '~or', 'fs-TAXI'])
  assert.deepEqual(glosses('Did you book the bus?'), ['IX-2', 'fs-BOOK', 'fs-BUS'])
})

test('acronyms in capitals are fingerspelled up to 5 letters', () => {
  assert.deepEqual(glosses('Pakidala po ito sa SSS office'), ['~pakidala', '~ito', 'fs-SSS', '~office'])
  assert.deepEqual(glosses('Your ID card please'), ['POSS-2', 'fs-ID', 'fs-CARD', 'PLEASE'])
})

test('grammar words are never fingerspelled; longer words are skipped as before', () => {
  assert.deepEqual(glosses('I can get it from the room'), ['IX-1', 'CAN', '~get', '~it', '~from', 'ROOM'])
  assert.deepEqual(glosses('Kung gusto mo pa'), ['~kung', 'IX-2', 'WANT', '~pa'])
  assert.deepEqual(glosses('The hospital is closed'), ['~hospital', '~closed'])
})

test('names are still fingerspelled at any length', () => {
  assert.deepEqual(glosses('Maria and Josefina came'), ['fs-MARIA', 'fs-JOSEFINA', 'COME'])
})

test('a saved reply records short words as fingerspelled, not unsigned (plan F3 fields)', () => {
  assert.deepEqual(plain(avatarRecord('Book the bus at the registrar')), { avatarGlosses: ['fs-BOOK', 'fs-BUS'], unsignedWords: ['registrar'] })
})

test('the report counts unsigned and fingerspelled words in staff replies only, by count', () => {
  const sessions = [
    { id: 's1', messages: [{ source: 'speech', text: 'Book the bus at the registrar' }, { source: 'sign', text: 'Registrar.' }] },
    { id: 's2', messages: [{ source: 'phrase', text: 'Go to the registrar' }, { source: 'speech', text: '' }] },
  ]
  const summary = summarize(sessions, textToGlosses)
  assert.equal(summary.replies, 2)
  assert.deepEqual(summary.unsigned[0], { word: 'registrar', count: 2, sessions: 2 })
  assert.deepEqual(summary.fingerspelled.map(row => row.word), ['book', 'bus'])
})

test('a name opening a sentence is fingerspelled when a name follows it', () => {
  assert.deepEqual(glosses('Maria and Jose came'), ['fs-MARIA', 'fs-JOSE', 'COME'])
  assert.deepEqual(glosses('Hello. Roberto Santos is here'), ['HELLO', 'fs-ROBERTO', 'fs-SANTOS', '~here'])
  assert.deepEqual(glosses('Roberto at Josefina'), ['fs-ROBERTO', 'fs-JOSEFINA'])
})

test('ordinary capitalized first words are not fingerspelled', () => {
  assert.deepEqual(glosses('Please wait'), ['WAIT', 'PLEASE'])
  assert.deepEqual(glosses('Take the bus or a taxi'), ['~take', 'fs-BUS', '~or', 'fs-TAXI'])
  assert.deepEqual(glosses('Roberto came'), ['~roberto', 'COME'])
  assert.deepEqual(glosses('Tomorrow Maria will come').includes('fs-MARIA'), true)
})
