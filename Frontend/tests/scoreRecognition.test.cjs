const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')

const { intendedSigns, tally, summarize, family } = require('../scripts/scoreRecognition.cjs')
const { align, parseSettings, withSettings } = require('../scripts/replayCameraDiagnostics.cjs')
const vocabulary = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../scripts/recognition-tests/signs100.json'), 'utf8'))

test('drills expand to each label signed `repeat` times, sentences split on |', () => {
  assert.deepEqual(intendedSigns({ intended: { list: ['THANK_YOU', 'LEFT'], repeat: 2 } }, vocabulary), [['THANK_YOU', 'THANK_YOU', 'LEFT', 'LEFT']])
  assert.equal(intendedSigns({ intended: { list: 'letters' } }, vocabulary)[0].length, 130)
  assert.equal(intendedSigns({ intended: { list: 'signs', repeat: 1 } }, vocabulary)[0].length, 100)
  assert.deepEqual(intendedSigns({ intended: 'IX-2 SAD WHY | IX-1 NO' }, vocabulary), [['IX-2', 'SAD', 'WHY'], ['IX-1', 'NO']])
  assert.throws(() => intendedSigns({ name: 'x', intended: { list: 'nope' } }, vocabulary))
})

test('the 100-sign list is the vocabulary in alphabetical (drill) order', () => {
  assert.equal(vocabulary.length, 100)
  assert.deepEqual(vocabulary, [...vocabulary].sort())
  assert.ok(vocabulary.includes('THANK_YOU') && vocabulary.includes('WAVE_GREETING') && !vocabulary.includes('IX-1'))
})

test('tallies split correct, wrong, missed and extra by label and family', () => {
  const intended = ['L', 'L', 'LEFT', 'LEFT', 'IX-1']
  const score = align(['L', 'L', 'L', 'LEFT', 'NO', 'IX-1'], intended)
  const perLabel = tally(score, intended, {})
  assert.deepEqual(perLabel.LEFT, { intended: 2, correct: 1, wrong: 1, missed: 0, extra: 0 })
  assert.equal(perLabel.L.correct, 2)
  const { families, topConfusions } = summarize(perLabel, { 'LEFT→L': 1 })
  assert.equal(families.letters.correct, 2)
  assert.equal(families.signs.wrong, 1)
  assert.equal(families.ixposs.correct, 1)
  assert.equal(families.all.intended, 5)
  assert.equal(families.all.extra, 1)
  assert.deepEqual(topConfusions, [['LEFT→L', 1]])
  assert.equal(family('POSS-3pl'), 'ixposs')
})

test('--settings rebuilds the confirmation the way the app does', () => {
  assert.deepEqual(parseSettings('90/50'), { minimumConfidence: .9, acceptanceMs: 50 })
  assert.throws(() => parseSettings('9/50'))
  const data = { minimumConfidence: .8, settings: { strideMs: 150, confirmationMs: 1, confirmationWindows: 2, confirmationHistory: 4, windowMs: 1333 } }
  assert.deepEqual(withSettings(data, null), { settings: data.settings, minimumConfidence: .8 })
  const slow = withSettings(data, { minimumConfidence: .75, acceptanceMs: 300 })
  assert.equal(slow.minimumConfidence, .75)
  assert.deepEqual(slow.settings, { ...data.settings, confirmationMs: 300, confirmationWindows: 2, confirmationHistory: 4 })
  assert.equal(withSettings(data, { minimumConfidence: 1, acceptanceMs: 1000 }).settings.confirmationWindows, 7)
})
