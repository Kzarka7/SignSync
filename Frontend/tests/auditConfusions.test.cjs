// B1 confusion audit ("2026-12-17 Live Function Improvement Plan"): alignment, pair counts and examples.
const { test } = require('node:test')
const assert = require('node:assert/strict')

const { alignSteps, auditGroup, ranked, unordered, intendedSigns, markdown, family } = require('../scripts/auditConfusions.cjs')
const { align } = require('../scripts/replayCameraDiagnostics.cjs')

const entry = (label, decisionMs, file = 'run-a.json') => ({ label, decisionMs, file, score: 0.951, window: [decisionMs - 600, decisionMs],
  top3: [{ label, score: 0.951 }, { label: 'SICK', score: 0.04 }] })

test('the alignment keeps which accepted sign each step used and agrees with the replay tool', () => {
  const got = ['IX-1', 'KNOW', 'GOOD', 'OK']
  const want = ['IX-1', 'SICK', 'GOOD', 'HOW']
  const steps = alignSteps(got, want)
  assert.deepEqual(steps.map(s => s.op), ['correct', 'wrong', 'correct', 'wrong'])
  assert.equal(steps[1].got, 1)
  const counted = align(got, want)
  assert.equal(steps.filter(s => s.op === 'correct').length, counted.correct)
  assert.deepEqual(steps.filter(s => s.op === 'wrong').map(s => `${s.want}→${got[s.got]}`), counted.wrong)
  assert.deepEqual(alignSteps(['A'], ['A', 'B']).map(s => s.op), ['correct', 'missed'])
  assert.deepEqual(alignSteps(['A', 'X', 'B'], ['A', 'B']).map(s => s.op), ['correct', 'extra', 'correct'])
})

test('a group adds its confusions with files, example windows and missed signs', () => {
  const into = { pairs: {}, missed: {} }
  const counts = auditGroup([entry('KNOW', 2000), entry('GOOD', 4000), entry('KNOW', 9000, 'run-b.json')],
    ['SICK', 'GOOD', 'HOW', 'SICK'], into)
  assert.deepEqual(counts, { correct: 1, wrong: 2, extra: 0, missed: 1, missedSigns: ['HOW'], extraSigns: [] })
  const pair = into.pairs['SICK→KNOW']
  assert.equal(pair.count, 2)
  assert.deepEqual(pair.files, ['run-a.json', 'run-b.json'])
  assert.deepEqual(pair.examples[0], { file: 'run-a.json', atS: 2, windowMs: [1400, 2000], score: 0.951, top3: entry('KNOW', 2000).top3 })
  assert.equal(pair.family, 'signs')
  assert.deepEqual(into.missed, { HOW: 1 })
})

test('pairs are ranked by count, and counted either way for the continuous-signing hand-off', () => {
  const into = { pairs: {}, missed: {} }
  auditGroup([entry('KNOW', 1000), entry('KNOW', 2000), entry('SICK', 3000), entry('O', 4000)], ['SICK', 'SICK', 'KNOW', 'OK'], into)
  assert.deepEqual(ranked(into.pairs).map(p => `${p.intended}→${p.recognized}:${p.count}`), ['SICK→KNOW:2', 'KNOW→SICK:1', 'OK→O:1'])
  assert.deepEqual(unordered(into.pairs)[0], { signs: ['KNOW', 'SICK'], count: 3, directions: { 'SICK→KNOW': 2, 'KNOW→SICK': 1 } })
  const text = markdown({ pairs: ranked(into.pairs), unordered: unordered(into.pairs), missed: [] })
  assert.match(text, /\| SICK → KNOW \| 2 \| 1 \|/)
})

test('drills expand to each label signed n times; families follow the label', () => {
  assert.deepEqual(intendedSigns({ name: 'd', intended: { list: ['A', 'B'], repeat: 2 } }), ['A', 'A', 'B', 'B'])
  assert.deepEqual(intendedSigns({ name: 's', intended: 'IX-2 SAD | WHY' }), ['IX-2', 'SAD', 'WHY'])
  assert.equal(intendedSigns({ name: 'l', intended: { list: 'letters', repeat: 1 } }).length, 26)
  assert.throws(() => intendedSigns({ name: 'v', intended: { list: 'signs' } }), /vocabulary/)
  assert.deepEqual(['A', 'IX-1pl', 'POSS-3', 'KNOW'].map(family), ['letters', 'ixposs', 'ixposs', 'signs'])
})
