// Confusion audit of labelled camera recordings ("2026-12-17 Live Function Improvement Plan", B1; hand-off H1 to the
// continuous-signing section): which sign was meant, which sign Live accepted instead, how often, and where.
//
//   node --max-old-space-size=8192 scripts/auditConfusions.cjs <manifest.json> [--root <folder>] [--cache cache.json]
//        [--endpoint ws://localhost:8000/ws/translate] [--latency 50] [--json confusion-pairs.json] [--markdown top.md]
//
// The manifest is the Sign Recognition plan's format (Frontend/scripts/recognition-tests/*.json on its branch):
//   { "root": "<folder the files are relative to>", "vocabulary": [<the 100 signs in drill order>],
//     "groups": [ { "name", "signer", "kind": "drill" | "sentences", "files": [...], "scored": true,
//                   "intended": "<signs, sentences split by |>" | { "list": "letters" | "ixposs" | "signs" | [labels], "repeat": 5 } } ] }
// A group's files are replayed in order through the CURRENT recognizer with Live's model and session options (joint v3
// All, readings from the running backend, each export's own confidence / acceptance), their accepted signs joined, then
// aligned to what was meant (edit distance). A drill is each listed label signed `repeat` times in order.
//
// Prints the top confusions (intended → accepted) overall and per family (signs, IX/POSS, letters), each with its
// count, files and example windows (export, time, window span, score, top 3), plus the pairs regardless of direction
// and the most missed signs. --json writes all of it (the H1 file).
// Local developer tooling: reads exports and asks the backend for readings; changes nothing.
const fs = require('node:fs')
const path = require('node:path')
const { replay, createPredictor } = require('./replayCameraDiagnostics.cjs')

const LIVE_MODEL = 'lab-joint-v3-all'
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
// The order the owner signs the IX/POSS drill in (singular, then plural), as in the Sign Recognition plan's manifest.
const IX_POSS_DRILL = ['IX-1', 'IX-2', 'IX-3', 'IX-1pl', 'IX-2pl', 'IX-3pl', 'POSS-1', 'POSS-2', 'POSS-3', 'POSS-1pl', 'POSS-2pl', 'POSS-3pl']
const IX_POSS = new Set(IX_POSS_DRILL)
const family = label => LETTERS.includes(label) ? 'letters' : IX_POSS.has(label) ? 'ixposs' : 'signs'

function parseArgs(argv) {
  const args = { manifest: null, root: null, cache: null, endpoint: 'ws://localhost:8000/ws/translate', latency: 50, json: null, markdown: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--root') args.root = argv[++i]
    else if (a === '--cache') args.cache = argv[++i]
    else if (a === '--endpoint') args.endpoint = argv[++i]
    else if (a === '--latency') args.latency = Number(argv[++i])
    else if (a === '--json') args.json = argv[++i]
    else if (a === '--markdown') args.markdown = argv[++i]
    else args.manifest = a
  }
  if (!args.manifest) throw Error('Usage: node scripts/auditConfusions.cjs <manifest.json> (see the header)')
  return args
}

function intendedSigns(group, vocabulary) {
  const spec = group.intended
  if (typeof spec === 'string') return spec.split('|').flatMap(s => s.trim().split(/\s+/).filter(Boolean))
  const list = Array.isArray(spec.list) ? spec.list : { letters: LETTERS, ixposs: IX_POSS_DRILL, signs: vocabulary }[spec.list]
  if (!list?.length) throw Error(`${group.name}: unknown or empty drill list ${spec.list}` + (spec.list === 'signs' ? ' (the manifest needs "vocabulary")' : ''))
  return list.flatMap(label => Array(spec.repeat ?? 5).fill(label))
}

// Edit-distance alignment (same costs and tie order as replayCameraDiagnostics.align) that keeps which accepted
// entry each step used: [{ op: 'correct' | 'wrong' | 'extra' | 'missed', got: index | null, want: label | null }].
function alignSteps(got, want) {
  const n = got.length, m = want.length
  const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => i + j))
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (got[i - 1] === want[j - 1] ? 0 : 1))
  const steps = []
  let i = n, j = m
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (got[i - 1] === want[j - 1] ? 0 : 1)) {
      steps.push({ op: got[i - 1] === want[j - 1] ? 'correct' : 'wrong', got: i - 1, want: want[j - 1] }); i--; j--
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) { steps.push({ op: 'extra', got: i - 1, want: null }); i-- }
    else { steps.push({ op: 'missed', got: null, want: want[j - 1] }); j-- }
  }
  return steps.reverse()
}

// Collects confusions from one group: `accepted` are the replayed transcript entries with their file and window.
function auditGroup(accepted, intended, into) {
  const steps = alignSteps(accepted.map(entry => entry.label), intended)
  const counts = { correct: 0, wrong: 0, extra: 0, missed: 0, missedSigns: [], extraSigns: [] }
  for (const step of steps) {
    counts[step.op]++
    if (step.op === 'missed') { into.missed[step.want] = (into.missed[step.want] ?? 0) + 1; counts.missedSigns.push(step.want); continue }
    if (step.op === 'extra') { counts.extraSigns.push(accepted[step.got].label); continue }
    if (step.op !== 'wrong') continue
    const entry = accepted[step.got]
    const key = `${step.want}→${entry.label}`
    const pair = into.pairs[key] ??= { intended: step.want, recognized: entry.label, family: family(step.want), count: 0, files: [], examples: [] }
    pair.count++
    if (!pair.files.includes(entry.file)) pair.files.push(entry.file)
    if (pair.examples.length < 3) pair.examples.push({ file: entry.file, atS: +(entry.decisionMs / 1000).toFixed(2),
      windowMs: entry.window, score: +entry.score.toFixed(3), top3: entry.top3 })
  }
  return counts
}

function ranked(pairs) {
  return Object.values(pairs).sort((a, b) => b.count - a.count || a.intended.localeCompare(b.intended) || a.recognized.localeCompare(b.recognized))
}

// The same two signs confused either way (KNOW→SICK and SICK→KNOW are one pair for the continuous-signing section).
function unordered(pairs) {
  const out = {}
  for (const p of Object.values(pairs)) {
    const signs = [p.intended, p.recognized].sort()
    const entry = out[signs.join('/')] ??= { signs, count: 0, directions: {} }
    entry.count += p.count
    entry.directions[`${p.intended}→${p.recognized}`] = p.count
  }
  return Object.values(out).sort((a, b) => b.count - a.count || a.signs.join().localeCompare(b.signs.join()))
}

function markdown(result, top = 10) {
  const line = p => `| ${p.intended} → ${p.recognized} | ${p.count} | ${p.files.length} | ${p.examples.map(e => `${e.file.replace(/^.*diagnostics-|\.json$/g, '')} @ ${e.atS} s (${e.score}; ${e.top3.map(t => `${t.label} ${t.score}`).join(', ')})`).join('<br>')} |`
  const table = (title, list) => [`**${title}**`, '', '| Intended → accepted | Count | Exports | Example windows (export @ time, score; top 3) |', '|---|---|---|---|', ...list.slice(0, top).map(line), '']
  return [
    ...table('Top confusions, all families', result.pairs),
    ...table('Signs (100)', result.pairs.filter(p => p.family === 'signs')),
    ...table('IX/POSS', result.pairs.filter(p => p.family === 'ixposs')),
    ...table('Letters', result.pairs.filter(p => p.family === 'letters')),
    '**Pairs either way:** ' + result.unordered.slice(0, top).map(p => `${p.signs.join('/')} ×${p.count}`).join(', '),
    '', '**Most missed:** ' + result.missed.slice(0, top).map(m => `${m.label} ×${m.count}`).join(', '),
  ].join('\n')
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (typeof WebSocket === 'undefined') throw Error('Use Node.js 22 or newer for the built-in WebSocket client.')
  const manifest = JSON.parse(fs.readFileSync(args.manifest, 'utf8').replace(/^﻿/, ''))
  const base = args.root ?? manifest.root ?? path.dirname(args.manifest)
  const cache = new Map(args.cache && fs.existsSync(args.cache) ? Object.entries(JSON.parse(fs.readFileSync(args.cache, 'utf8'))) : [])
  const predictor = createPredictor(args.endpoint, cache)
  const into = { pairs: {}, missed: {} }, groups = []
  try {
    for (const group of manifest.groups) {
      if (group.scored === false) { console.log(`skip ${group.name} (not scored)`); continue }
      const accepted = []
      for (const file of group.files) {
        const data = JSON.parse(fs.readFileSync(path.resolve(base, file), 'utf8').replace(/^﻿/, ''))
        // Scored as Live runs today: joint v3 All with its session options, whatever the run was recorded with.
        data.modelMode = LIVE_MODEL
        const result = await replay(data, predictor, args.latency, {})
        const windows = new Map(result.rows.filter(row => row.requestId).map(row => [row.requestId, row]))
        for (const entry of result.transcript) {
          const row = windows.get(entry.requestId)
          accepted.push({ ...entry, file: path.basename(file), window: row ? [Math.round(row.startMs), Math.round(row.endMs)] : null,
            top3: (entry.alternatives ?? row?.prediction?.top3 ?? []).slice(0, 3).map(t => ({ label: t.label, score: +t.score.toFixed(3) })) })
        }
        if (args.cache) fs.writeFileSync(args.cache, JSON.stringify(Object.fromEntries(cache)))
      }
      const counts = auditGroup(accepted, intendedSigns(group, manifest.vocabulary), into)
      groups.push({ name: group.name, signer: group.signer ?? null, files: group.files.map(f => path.basename(f)), ...counts })
      console.log(`${group.name}: correct ${counts.correct}, wrong ${counts.wrong}, missed ${counts.missed}, extra ${counts.extra}`)
    }
  } finally { predictor.close() }
  const result = { generated: new Date().toISOString(), manifest: path.basename(args.manifest), model: LIVE_MODEL,
    settings: 'each export\'s own minimum confidence and acceptance', groups,
    pairs: ranked(into.pairs), unordered: unordered(into.pairs),
    missed: Object.entries(into.missed).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)) }
  const text = markdown(result)
  console.log('\n' + text + '\n\nbackend calls ' + JSON.stringify(predictor.stats()))
  if (args.json) fs.writeFileSync(args.json, JSON.stringify(result, null, 1))
  if (args.markdown) fs.writeFileSync(args.markdown, text + '\n')
}

module.exports = { alignSteps, auditGroup, ranked, unordered, intendedSigns, markdown, family }
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1 })
