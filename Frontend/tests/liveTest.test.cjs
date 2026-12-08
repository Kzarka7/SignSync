const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

const scoring = load('src/services/liveTest/liveTestScoring.ts')
const scripts = load('src/services/liveTest/liveTestScripts.ts')
const { LIVE_SIGN_LABELS, ALPHABET_LABELS } = load('src/services/signs/signCatalog.ts')
const { COMPOSED_SIGNS } = load('src/services/landmarks/composedSigns.ts')
const plain = value => JSON.parse(JSON.stringify(value))

const caption = (label, atMs) => ({ label, score: 0.9, atMs, requestId: `${label}-${atMs}` })
const item = (expected, labels, extra = {}) => ({
  itemId: expected.join('-') || 'idle', kind: expected.length === 1 ? 'sign' : expected.length ? 'sequence' : 'idle',
  prompt: '', expected, captions: labels.map((label, i) => caption(label, 1000 * (i + 1))),
  durationMs: 5000, skipped: false, redos: 0, ...extra,
})

test('alignment counts matches, substitutions, deletions and insertions', () => {
  const ops = plain(scoring.align(['WANT', 'WATER', 'PLEASE'], ['WANT', 'DRINK', 'PLEASE', 'YES']))
  assert.deepEqual(ops.map(o => o.op), ['match', 'sub', 'match', 'ins'])
  assert.deepEqual(plain(scoring.align(['NAME', 'WHAT'], ['WHAT'])).map(o => o.op), ['del', 'match'])
  assert.deepEqual(plain(scoring.align([], ['HELLO'])).map(o => o.op), ['ins'])
})

test('item score: exact, first caption, and response time when the sequence completes', () => {
  const right = scoring.scoreItem(item(['HELLO'], ['HELLO']))
  assert.equal(right.exact, true); assert.equal(right.firstCorrect, true); assert.equal(right.responseMs, 1000)
  const late = scoring.scoreItem(item(['HELLO'], ['YES', 'HELLO']))
  assert.equal(late.exact, false); assert.equal(late.firstCorrect, false)
  assert.equal(late.substitutions + late.insertions, 1); assert.equal(late.responseMs, 2000)
  const sentence = scoring.scoreItem(item(['NAME', 'WHAT'], ['NAME', 'YES', 'WHAT']))
  assert.equal(sentence.exact, false); assert.equal(sentence.insertions, 1); assert.equal(sentence.responseMs, 3000)
  assert.equal(scoring.scoreItem(item(['HELLO'], [])).responseMs, null)
})

test('run summary: rates, confusions, per-sign table and idle false captions per minute', () => {
  const run = { items: [
    item(['HELLO'], ['HELLO']),
    item(['NINE'], ['SIX']),
    item(['TWO'], ['TWO']),
    item(['NAME', 'WHAT'], ['NAME', 'WHAT']),
    item(['SICK'], [], { skipped: true }),
    item([], ['YES', 'NO'], { durationMs: 20000 }),
    item([], [], { durationMs: 40000 }),
  ] }
  const summary = scoring.summarizeRun(run)
  assert.equal(summary.scored, 4); assert.equal(summary.skipped, 1); assert.equal(summary.exact, 3)
  assert.equal(summary.exactRate, 0.75)
  assert.equal(summary.firstCorrectRate, 2 / 3)
  assert.equal(summary.errorRate, 1 / 5)
  assert.deepEqual(plain(summary.confusions), [{ expected: 'NINE', got: 'SIX', count: 1 }])
  assert.equal(summary.labels[0].label, 'NINE') // worst first
  assert.equal(summary.idleSeconds, 60)
  assert.equal(summary.idleFalseCaptions, 2)
  assert.equal(summary.idleFalsePerMinute, 2)
  assert.deepEqual(plain(summary.falseLabels).map(f => f.label).sort(), ['NO', 'YES'])
  assert.equal(summary.responseMedianMs, 1000)
})

test('an empty or all-skipped run has no rates instead of dividing by zero', () => {
  const summary = scoring.summarizeRun({ items: [item(['HELLO'], [], { skipped: true })] })
  assert.equal(summary.exactRate, null); assert.equal(summary.errorRate, null); assert.equal(summary.idleFalsePerMinute, null)
})

test('comparing two runs lists signs fixed and broken', () => {
  const before = { items: [item(['HELLO'], ['HELLO']), item(['NINE'], ['SIX']), item(['TWO'], ['TWO'])] }
  const after = { items: [item(['HELLO'], ['YES']), item(['NINE'], ['NINE']), item(['TWO'], ['TWO'])] }
  const change = scoring.compareRuns(before, after)
  assert.deepEqual(plain(change.fixed), ['NINE'])
  assert.deepEqual(plain(change.broke), ['HELLO'])
  assert.equal(change.exactRate, 0)
})

test('CSV: one row per item, quoted where needed', () => {
  const run = { id: 'r1', scriptId: 'sentences', signer: 'U1, clinic', model: 'm', items: [item(['NAME', 'WHAT'], ['NAME', 'WHAT'])] }
  const lines = scoring.runToCsv(run).trim().split('\n')
  assert.equal(lines.length, 2)
  assert.match(lines[1], /^r1,sentences,"U1, clinic",m,1,NAME-WHAT,sequence,NAME WHAT,NAME WHAT,0\.900 0\.900,true,0,0,0,2000,5000,false,0$/)
})

test('scripts: every expected label is one Live can caption', () => {
  const known = new Set([...LIVE_SIGN_LABELS, ...ALPHABET_LABELS, ...COMPOSED_SIGNS.map(sign => sign.label)])
  for (const script of scripts.LIVE_TEST_SCRIPTS) {
    for (const entry of script.items) for (const label of entry.expected) assert.ok(known.has(label), `${script.id}: ${label}`)
    const ids = script.items.map(entry => entry.id)
    assert.equal(new Set(ids).size, ids.length, `${script.id} has duplicate item ids`)
    if (script.mode === 'fingerspelling') for (const entry of script.items) assert.ok(entry.expected.every(l => /^[A-Z]$/.test(l)))
  }
  const signs = scripts.scriptById('signs100')
  assert.deepEqual(plain(signs.items.map(entry => entry.expected[0])).sort(), [...LIVE_SIGN_LABELS].sort())
  for (const entry of scripts.scriptById('idle').items) { assert.equal(entry.expected.length, 0); assert.ok(entry.idleSeconds > 0) }
})

test('shuffled order is repeatable from the seed and keeps multi-sign items last', () => {
  const alphabet = scripts.scriptById('alphabet')
  const a = scripts.orderItems(alphabet, 42).map(entry => entry.id)
  assert.deepEqual(plain(scripts.orderItems(alphabet, 42).map(entry => entry.id)), plain(a))
  assert.notDeepEqual(plain(scripts.orderItems(alphabet, 7).map(entry => entry.id)), plain(a))
  assert.deepEqual(plain([...a].sort()), plain(alphabet.items.map(entry => entry.id).sort()))
  assert.ok(a.slice(-6).every(id => id.startsWith('name-')))
  assert.deepEqual(plain(scripts.orderItems(scripts.scriptById('sentences'), 42)), plain(scripts.scriptById('sentences').items))
})

test('saved runs: newest first, replaced by id, capped, and bad data ignored', () => {
  const storageLib = load('src/services/liveTest/liveTestStorage.ts')
  const data = new Map()
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) }
  const run = id => ({ schema: scoring.LIVE_TEST_SCHEMA, id, items: [] })
  storageLib.saveRun(storage, run('a'))
  storageLib.saveRun(storage, run('b'))
  storageLib.saveRun(storage, { ...run('a'), signer: 'P1' })
  assert.deepEqual(plain(storageLib.readRuns(storage).map(r => r.id)), ['a', 'b'])
  for (let i = 0; i < storageLib.MAX_SAVED_RUNS + 5; i++) storageLib.saveRun(storage, run(`x${i}`))
  assert.equal(storageLib.readRuns(storage).length, storageLib.MAX_SAVED_RUNS)
  assert.deepEqual(plain(storageLib.deleteRun(storage, 'x0').map(r => r.id)).includes('x0'), false)
  data.set(storageLib.LIVE_TEST_RUNS_KEY, '{broken')
  assert.equal(storageLib.readRuns(storage).length, 0)
  assert.equal(storageLib.parseRunFile('{"schema":"other"}'), null)
  assert.equal(storageLib.parseRunFile(JSON.stringify(run('f'))).id, 'f')
})
