const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { readCorrections, summarize } = require('../scripts/reportCorrections.cjs')

const c = (predictedLabel, correctedLabel, extra = {}) => ({ messageId: Math.random().toString(36), sessionId: 's1', predictedLabel, correctedLabel,
  confidence: 90, model: 'lab-joint-v3-all', correctedAt: '2026-12-14T10:00:00Z', ...extra })

test('corrections are counted per pair and split into model, decoder and dropped errors (plan D4)', () => {
  const summary = summarize([
    c('DRINK', 'NUMBER', { confidence: 80 }), c('DRINK', 'NUMBER', { sessionId: 's2', confidence: 96 }),
    c('V', 'TWO', { reading: 'V', decodedBy: 'model' }),
    c('TWO', 'TWO', { reading: 'V', decodedBy: 'context' }), // the model was right, the decoder changed it
    c('SICK', 'SICK', { reading: 'SICK', decodedBy: 'dropped' }), // left out of the sentence
    c('GOOD', 'GOOD', { reading: 'GOOD' }), // back to what was shown: not a correction
  ])
  assert.equal(summary.counted, 5)
  assert.deepEqual(summary.pairs[0], { shown: 'DRINK', signed: 'NUMBER', count: 2, model: 2, decoder: 0, dropped: 0,
    medianConfidence: 96, sessions: 2, models: ['lab-joint-v3-all'] })
  const two = summary.pairs.find(p => p.signed === 'TWO')
  assert.deepEqual([two.shown, two.count, two.model, two.decoder], ['V', 2, 1, 1])
  const sick = summary.pairs.find(p => p.signed === 'SICK')
  assert.deepEqual([sick.shown, sick.count, sick.dropped], ['SICK', 1, 1], 'a dropped sign put back counts')
  assert.equal(summary.pairs.some(p => p.signed === 'GOOD'), false)
  assert.deepEqual(summary.mostCorrected[0], { sign: 'NUMBER', count: 2 })
})

test('reads a Settings export and the backend database', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'corrections-'))
  const exported = path.join(dir, 'signsync-sign-corrections-2026-12-19.json')
  fs.writeFileSync(exported, JSON.stringify({ schemaVersion: 1, count: 1, corrections: [c('FAST', 'WAVE_GREETING')] }))
  assert.equal(readCorrections(exported)[0].correctedLabel, 'WAVE_GREETING')
  const { DatabaseSync } = require('node:sqlite')
  const file = path.join(dir, 'signsync.sqlite3')
  const db = new DatabaseSync(file)
  db.exec('CREATE TABLE sign_corrections (payload TEXT, corrected_at TEXT)')
  db.prepare('INSERT INTO sign_corrections VALUES (?, ?)').run(JSON.stringify(c('MOTHER', 'WAVE_GREETING')), '2026-12-09')
  db.close()
  assert.equal(readCorrections(file)[0].predictedLabel, 'MOTHER')
})
