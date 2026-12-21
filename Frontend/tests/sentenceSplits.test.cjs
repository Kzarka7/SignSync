// Plan D3: split / merge scoring of replayed sentences (scripts/reportSentenceSplits.cjs).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { boundaryErrors, pauses, variants, lateJoin } = require('../scripts/reportSentenceSplits.cjs')

const expect = [['IX-1', 'NEED', 'HELP'], ['ROOM', 'WHERE']]

test('utterances that match the sentences have no boundary errors', () => {
  assert.deepEqual(boundaryErrors([['IX-1', 'NEED', 'HELP'], ['ROOM', 'WHERE']], expect),
    { sentences: 2, judged: 2, splits: 0, merges: 0, wrong: 0 })
})

test('a sentence cut in two is a split; two sentences in one utterance are a merge', () => {
  assert.deepEqual(boundaryErrors([['IX-1'], ['NEED', 'HELP'], ['ROOM', 'WHERE']], expect),
    { sentences: 2, judged: 2, splits: 1, merges: 0, wrong: 1 })
  assert.deepEqual(boundaryErrors([['IX-1', 'NEED', 'HELP', 'ROOM', 'WHERE']], expect),
    { sentences: 2, judged: 2, splits: 0, merges: 1, wrong: 2 })
})

test('wrong, missing and extra signs do not count as boundary errors', () => {
  assert.deepEqual(boundaryErrors([['IX-1', 'WANT', 'HELP', 'GOOD'], ['WHERE']], expect),
    { sentences: 2, judged: 2, splits: 0, merges: 0, wrong: 0 })
  // A sentence with no recognized sign cannot be judged.
  assert.equal(boundaryErrors([['IX-1', 'NEED', 'HELP']], expect).judged, 1)
})

test('pauses are split into inside and between sentences', () => {
  const signs = [['IX-1', 0], ['NEED', 600], ['HELP', 1300], ['ROOM', 4300], ['WHERE', 5000]].map(([label, decisionMs]) => ({ label, decisionMs }))
  assert.deepEqual(pauses(signs, expect), { inside: [600, 700, 700], between: [3000] })
})

test('the variants change one wait at a time from the current settings', () => {
  const [[name, current], ...rest] = variants()
  assert.equal(name, 'current')
  for (const [, settings] of rest) {
    if ('lateJoinMs' in settings) { assert.equal(settings.handsDownMs, 900); continue }
    const changed = Object.keys(current).filter(key => settings[key] !== current[key])
    assert.ok(changed.length === 1 || changed.every(key => key.startsWith('pause')), changed.join())
  }
})

test('pauses between two recordings are skipped (each has its own clock)', () => {
  const signs = [['IX-1', 0, 0], ['NEED', 600, 0], ['HELP', 1300, 0], ['ROOM', 100, 1], ['WHERE', 800, 1]].map(([label, decisionMs, file]) => ({ label, decisionMs, file }))
  assert.deepEqual(pauses(signs, expect), { inside: [600, 700, 700], between: [] })
})

test('late join: an unfinished sentence takes in the next one only when it follows soon', () => {
  const u = (labels, firstSignMs, endMs, reason = 'hands-down') => ({ labels, confirmed: labels, firstSignMs, endMs, reason })
  const state = labels => labels.at(-1) === 'WHERE' || labels.at(-1) === 'YES' ? 'terminal' : 'complete'
  const joined = (list, ms) => lateJoin(list, ms, state).map(x => x.confirmed.join(' '))
  assert.deepEqual(joined([u(['IX-1'], 0, 3000), u(['NEED', 'HELP'], 4000, 6000)], 1500), ['IX-1 NEED HELP'])
  assert.deepEqual(joined([u(['IX-1'], 0, 3000), u(['NEED', 'HELP'], 5000, 6000)], 1500), ['IX-1', 'NEED HELP'], 'too late')
  assert.deepEqual(joined([u(['YES'], 0, 1000), u(['IX-1', 'STUDENT'], 1500, 3000)], 1500), ['YES', 'IX-1 STUDENT'], 'a whole answer stays')
  assert.deepEqual(joined([u(['IX-1'], 0, 3000, 'ended'), u(['GO'], 3100, 4000)], 1500), ['IX-1', 'GO'], 'stopped by the user')
  assert.deepEqual(joined([u(['IX-1'], 0, 3000), u(['NEED', 'HELP'], 4000, 6000)], 0), ['IX-1', 'NEED HELP'], 'off')
})
