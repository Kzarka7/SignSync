// Builds Recognition Tests/confusion-pairs.json from a scoreRecognition report (phase 2.1 of the Sign Recognition plan).
//   node scripts/recognition-tests/buildConfusionPairs.cjs <report.json> src/services/nlp/confusablePairs.ts <out.json>
// Lists every pair misread at least 4 times over both boards (or 3 on one) and whether the context decoder knows it.
const fs = require('fs'), path = require('path'), r = JSON.parse(fs.readFileSync(path.resolve(process.argv[2]), 'utf8'))
const src = fs.readFileSync(process.argv[3], 'utf8')
const pairs = new Set([...src.matchAll(/\['([^']+)', '([^']+)'\]/g)].map(m => [m[1], m[2]].sort().join('|')))
const tally = {}
for (const board of ['deployed', 'heldout']) for (const g of r.boards[board].groups) for (const w of g.wrong || []) {
  const [a, b] = w.split('→'); const k = [a, b].sort().join('|')
  const t = (tally[k] ??= { pair: [a, b].sort(), deployed: 0, heldout: 0, directions: {}, recordings: [] })
  t[board]++; t.directions[w] = (t.directions[w] || 0) + 1; if (!t.recordings.includes(g.name)) t.recordings.push(g.name)
}
const rows = Object.values(tally).map(t => ({ ...t, total: t.deployed + t.heldout, inDecoder: pairs.has(t.pair.join('|')) }))
  .filter(t => t.total >= 4 || t.deployed >= 3 || t.heldout >= 3)
  .sort((a, b) => b.total - a.total || b.heldout - a.heldout)
const out = { about: 'Phase 2.1 confusion audit (2026-12-17 Sign Recognition Improvement Plan). Source: Recognition Tests/results/2026-12-17 baseline 90-50.json, the owner\'s 19 recordings 12-10..12-15 replayed at 90%/50 ms. deployed = lab-joint-v3-all; heldout = fold 0 (never saw the owner). Pairs listed: at least 4 misreads over both boards, or 3 on one. inDecoder: listed in Frontend/src/services/nlp/confusablePairs.ts.',
  settings: r.settings, top10: rows.slice(0, 10).map(t => t.pair.join(' / ')), pairs: rows }
fs.writeFileSync(process.argv[4], JSON.stringify(out, null, 1) + '\n')
console.log(rows.length, 'pairs;', rows.filter(t => !t.inDecoder).map(t => `['${t.pair[0]}', '${t.pair[1]}'] ${t.deployed}/${t.heldout}`).join('\n'))
