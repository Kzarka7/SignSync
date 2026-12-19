// Which signs staff correct most in Live, and to what ("2026-12-17 Live Function Improvement Plan", D4).
// Real-use confusions to set next to the drill audit (B1, auditConfusions.cjs).
//
//   node scripts/reportCorrections.cjs [corrections.json | signsync.sqlite3] [--json out.json]
//
// Input: a Settings > Sign corrections export (signsync-sign-corrections-*.json), or the backend database
// (default: Backend/data/signsync.sqlite3, opened read-only, so the backend can keep running).
// Each correction is counted once per pair "shown → really signed", and split by who was wrong:
//   - model: the model's own label was shown and was wrong;
//   - decoder: the model was right, but the sentence decoder changed it (decodedBy class/context);
//   - dropped: the decoder left the sign out of the sentence.
// Local developer tooling: reads, changes nothing.
const fs = require('node:fs')
const path = require('node:path')

function readCorrections(file) {
  if (/\.sqlite3?$|\.db$/.test(file)) {
    const { DatabaseSync } = require('node:sqlite')
    const db = new DatabaseSync(file, { readOnly: true })
    try { return db.prepare('SELECT payload FROM sign_corrections ORDER BY corrected_at ASC').all().map(row => JSON.parse(row.payload)) }
    finally { db.close() }
  }
  const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  return Array.isArray(data) ? data : data.corrections ?? []
}

function whoWasWrong(correction) {
  if (correction.decodedBy === 'dropped') return 'dropped'
  if ((correction.decodedBy === 'class' || correction.decodedBy === 'context') && correction.predictedLabel === correction.correctedLabel) return 'decoder'
  return 'model'
}

function summarize(corrections) {
  const pairs = new Map(), signs = new Map()
  for (const c of corrections) {
    const shown = c.reading ?? c.predictedLabel
    // A correction back to what was shown is no correction; a dropped sign was not shown, so putting it back counts.
    if (shown === c.correctedLabel && c.decodedBy !== 'dropped') continue
    const key = `${shown}→${c.correctedLabel}`
    const pair = pairs.get(key) ?? { shown, signed: c.correctedLabel, count: 0, model: 0, decoder: 0, dropped: 0, confidences: [], sessions: new Set(), models: new Set() }
    pair.count++
    pair[whoWasWrong(c)]++
    if (typeof c.confidence === 'number') pair.confidences.push(c.confidence)
    pair.sessions.add(c.sessionId)
    if (c.model) pair.models.add(c.model)
    pairs.set(key, pair)
    signs.set(c.correctedLabel, (signs.get(c.correctedLabel) ?? 0) + 1)
  }
  const median = values => values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] : null
  const list = [...pairs.values()].sort((a, b) => b.count - a.count || a.shown.localeCompare(b.shown))
    .map(p => ({ shown: p.shown, signed: p.signed, count: p.count, model: p.model, decoder: p.decoder, dropped: p.dropped,
      medianConfidence: median(p.confidences), sessions: p.sessions.size, models: [...p.models] }))
  const dates = corrections.map(c => c.correctedAt).filter(Boolean).sort()
  return {
    corrections: corrections.length, counted: list.reduce((n, p) => n + p.count, 0),
    sessions: new Set(corrections.map(c => c.sessionId)).size, from: dates[0] ?? null, to: dates.at(-1) ?? null,
    pairs: list,
    mostCorrected: [...signs.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([sign, count]) => ({ sign, count })),
  }
}

function print(summary) {
  console.log(`${summary.counted} corrections in ${summary.sessions} sessions (${summary.from?.slice(0, 10) ?? '-'} to ${summary.to?.slice(0, 10) ?? '-'})`)
  if (!summary.pairs.length) return
  console.log('\nShown → really signed            count  model decoder dropped  median conf  sessions')
  for (const p of summary.pairs) {
    console.log(`${`${p.shown} → ${p.signed}`.padEnd(32)} ${String(p.count).padStart(5)}  ${String(p.model).padStart(5)} ${String(p.decoder).padStart(7)}`
      + ` ${String(p.dropped).padStart(7)}  ${(p.medianConfidence === null ? '-' : p.medianConfidence.toFixed(1) + '%').padStart(11)}  ${String(p.sessions).padStart(8)}`)
  }
  console.log('\nSigns most often missed: ' + summary.mostCorrected.map(s => `${s.sign} ${s.count}`).join(', '))
}

if (require.main === module) {
  const args = process.argv.slice(2)
  const jsonAt = args.indexOf('--json')
  const jsonOut = jsonAt >= 0 ? args.splice(jsonAt, 2)[1] : null
  const input = args[0] ?? path.resolve(__dirname, '../../Backend/data/signsync.sqlite3')
  if (!fs.existsSync(input)) { console.error(`No corrections at ${input}. Usage: node scripts/reportCorrections.cjs [corrections.json | signsync.sqlite3] [--json out.json]`); process.exit(1) }
  const summary = summarize(readCorrections(input))
  print(summary)
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ source: path.basename(input), ...summary }, null, 1))
}

module.exports = { readCorrections, summarize, whoWasWrong }
