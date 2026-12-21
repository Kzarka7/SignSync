// Two scoreboards for sign recognition ("2026-12-17 Sign Recognition Improvement Plan", phase 1.3).
//
//   node --max-old-space-size=8192 scripts/scoreRecognition.cjs <manifest.json> [--root <folder>] [--settings 90/50]
//        [--boards deployed,heldout] [--cache cache.json] [--out report.json] [--markdown report.md] [--endpoint ws://...]
//        [--options '{"poss3Check":false}'] [--mirror]
//
// Every run in the manifest is replayed through the CURRENT recognizer code (createDiagnosticSession, Live's joint v3
// All session options), with readings from:
//   - board "deployed": lab-joint-v3-all, the model Live runs (it was trained on the owner's clips too);
//   - board "heldout": the joint v3 person fold that never saw that run's signer (lab-joint-v3-all-heldout-p<k>), the
//     new-signer proxy. A change is kept only if this board doesn't get worse.
// Readings come from the models in-process (Backend/scripts/predict_worker.py, no dev server) unless --endpoint is given.
// --settings replays every run at one minimum confidence / acceptance (default: the app defaults, 90/50); "export"
// keeps each recording's own.
// --options adds session options on top of Live's (e.g. switch one rule off to see what it does on both boards).
//
// Manifest: { "root": "<folder the files are relative to>", "groups": [ { "name", "signer": "P1", "kind":
//   "drill" | "sentences", "files": [...], "intended": "<signs, sentences split by |>" | { "list": "letters" |
//   "ixposs" | "signs" | [labels], "repeat": 5 } , "scored": true } ] }
// A group's files are replayed one by one and their accepted signs joined in order, then aligned (edit distance) to
// what was meant. Drills are each listed label signed `repeat` times in order.
// Local developer tooling: reads exports; changes nothing.
const fs = require('node:fs')
const path = require('node:path')
const { replay, align, createPredictor, createLocalPredictor, parseSettings } = require('./replayCameraDiagnostics.cjs')
const load = require('./loadTypeScript.cjs')

const root = path.resolve(__dirname, '..')
const { JOINT_V3_MODES } = load(path.join(root, 'src/services/landmarks/jointV2Gates.ts'))
const { DEFAULT_RECOGNITION_SETTINGS } = load(path.join(root, 'src/services/recognitionSettings.ts'))
const { mirrorFeatures } = load(path.join(root, 'src/services/landmarks/mirrorSample.ts'))

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
// The order the owner signs the IX/POSS drill in (singular, then plural).
const IX_POSS_DRILL = ['IX-1', 'IX-2', 'IX-3', 'IX-1pl', 'IX-2pl', 'IX-3pl', 'POSS-1', 'POSS-2', 'POSS-3', 'POSS-1pl', 'POSS-2pl', 'POSS-3pl']
const IX_POSS = new Set(IX_POSS_DRILL)
// The 100-sign vocabulary in drill (alphabetical) order: recognition-tests/signs100.json, written from the backend's
// LABELS_100 (Backend/app/sign_motion_e74_recognition.py).
const family = label => LETTERS.includes(label) ? 'letters' : IX_POSS.has(label) ? 'ixposs' : 'signs'

const HELD_OUT = { P1: 'lab-joint-v3-all-heldout-p1', P2: 'lab-joint-v3-all-heldout-p2', P3: 'lab-joint-v3-all-heldout-p3',
  P4: 'lab-joint-v3-all-heldout-p4' }
const BOARDS = { deployed: () => JOINT_V3_MODES.all, heldout: signer => HELD_OUT[signer] }

function parseArgs(argv) {
  const args = { manifest: null, root: null, settings: 'default', boards: ['deployed', 'heldout'], cache: null, out: null,
    markdown: null, endpoint: null, latency: 50, options: {}, mirror: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--root') args.root = argv[++i]
    else if (a === '--settings') args.settings = argv[++i]
    else if (a === '--boards') args.boards = argv[++i].split(',')
    else if (a === '--cache') args.cache = argv[++i]
    else if (a === '--out') args.out = argv[++i]
    else if (a === '--markdown') args.markdown = argv[++i]
    else if (a === '--endpoint') args.endpoint = argv[++i]
    else if (a === '--latency') args.latency = Number(argv[++i])
    else if (a === '--options') args.options = JSON.parse(argv[++i])
    else if (a === '--mirror') args.mirror = true
    else args.manifest = a
  }
  if (!args.manifest) throw Error('Usage: node scripts/scoreRecognition.cjs <manifest.json> (see the header)')
  for (const board of args.boards) if (!BOARDS[board]) throw Error('Unknown board: ' + board)
  return args
}

function intendedSigns(group, vocabulary) {
  const spec = group.intended
  if (typeof spec === 'string') return spec.split('|').map(s => s.trim().split(/\s+/).filter(Boolean))
  const list = Array.isArray(spec.list) ? spec.list
    : { letters: LETTERS, ixposs: IX_POSS_DRILL, signs: vocabulary }[spec.list]
  if (!list) throw Error(group.name + ': unknown drill list ' + spec.list)
  return [list.flatMap(label => Array(spec.repeat ?? 5).fill(label))]
}

// Per-label tallies from an alignment of what was accepted to what was meant.
function tally(score, intended, into) {
  const add = (label, key) => { const t = into[label] ??= { intended: 0, correct: 0, wrong: 0, missed: 0, extra: 0 }; t[key]++ }
  for (const label of intended) add(label, 'intended')
  for (const pair of score.wrong) { const [want] = pair.split('→'); add(want, 'wrong') }
  for (const label of score.missed) add(label, 'missed')
  for (const label of score.extra) add(label, 'extra')
  for (const label of new Set(intended)) {
    const t = into[label]
    t.correct = t.intended - t.wrong - t.missed
  }
  return into
}

function summarize(perLabel, confusions) {
  const out = {}
  for (const [label, t] of Object.entries(perLabel)) {
    const f = out[family(label)] ??= { intended: 0, correct: 0, wrong: 0, missed: 0, extra: 0 }
    for (const k of Object.keys(f)) f[k] += t[k] ?? 0
  }
  const all = { intended: 0, correct: 0, wrong: 0, missed: 0, extra: 0 }
  for (const f of Object.values(out)) for (const k of Object.keys(all)) all[k] += f[k]
  out.all = all
  for (const f of Object.values(out)) f.errorRate = f.intended ? (f.wrong + f.missed + f.extra) / f.intended : null
  const top = Object.entries(confusions).sort((a, b) => b[1] - a[1]).slice(0, 15)
  return { families: out, topConfusions: top }
}

const pct = (n, d) => d ? (100 * n / d).toFixed(1) + '%' : '-'

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const manifest = JSON.parse(fs.readFileSync(args.manifest, 'utf8'))
  const base = args.root ?? manifest.root ?? path.dirname(args.manifest)
  const vocabulary = JSON.parse(fs.readFileSync(path.join(__dirname, 'recognition-tests', 'signs100.json'), 'utf8'))
  const override = args.settings === 'export' ? null
    : parseSettings(args.settings === 'default'
      ? `${DEFAULT_RECOGNITION_SETTINGS.minimumConfidence}/${DEFAULT_RECOGNITION_SETTINGS.acceptanceMs}` : args.settings)
  const cache = new Map(args.cache && fs.existsSync(args.cache) ? Object.entries(JSON.parse(fs.readFileSync(args.cache, 'utf8'))) : [])
  const predictor = args.endpoint ? createPredictor(args.endpoint, cache) : createLocalPredictor(cache)
  const report = { manifest: path.resolve(args.manifest), settings: override ?? 'each export', options: args.options, mirror: args.mirror, boards: {} }
  try {
    for (const board of args.boards) {
      const perLabel = {}, confusions = {}, groups = [], continuous = { pauses: [], fluent: [] }
      for (const group of manifest.groups) {
        const model = BOARDS[board](group.signer ?? 'P1')
        if (!model) throw Error(group.name + ': no held-out model for signer ' + group.signer)
        const accepted = []
        for (const file of group.files) {
          const data = JSON.parse(fs.readFileSync(path.resolve(base, file), 'utf8').replace(/^﻿/, ''))
          // Every run is scored as Live runs today: joint v3 All with its session options, whatever it was recorded with.
          data.modelMode = JOINT_V3_MODES.all
          // Plan B6: --mirror replays every run mirrored, as a left-handed signer's signing (Left-handed setting off).
          if (args.mirror) data.frames = data.frames.map(frame => ({ ...frame, features: mirrorFeatures(frame.features) }))
          const result = await replay(data, predictor, args.latency, args.options, { predictModel: model, override })
          accepted.push(...result.transcript.map(t => t.label))
        }
        const intended = intendedSigns(group, vocabulary).flat()
        const score = align(accepted, intended)
        const entry = { name: group.name, kind: group.kind, style: group.style ?? null, scored: group.scored !== false,
          correct: score.correct, intended: score.intended, wrong: score.wrong, extra: score.extra, missed: score.missed,
          accepted }
        groups.push(entry)
        console.log(`[${board}] ${group.name}: correct ${score.correct}/${score.intended}, wrong ${score.wrong.length}, `
          + `extra ${score.extra.length}, missed ${score.missed.length}${entry.scored ? '' : ' (not in totals)'}`)
        if (!entry.scored) continue
        tally(score, intended, perLabel)
        for (const pair of score.wrong) confusions[pair] = (confusions[pair] ?? 0) + 1
        if (group.kind === 'sentences') continuous[group.style === 'fluent' ? 'fluent' : 'pauses'].push(score)
      }
      const sentenceRate = list => {
        const n = list.reduce((s, x) => s + x.intended, 0)
        return n ? { intended: n, errorRate: list.reduce((s, x) => s + x.wrong.length + x.extra.length + x.missed.length, 0) / n } : null
      }
      report.boards[board] = { ...summarize(perLabel, confusions), perLabel, groups,
        sentences: { pauses: sentenceRate(continuous.pauses), fluent: sentenceRate(continuous.fluent) } }
      if (args.cache) fs.writeFileSync(args.cache, JSON.stringify(Object.fromEntries(cache)))
    }
  } finally { predictor.close() }
  const lines = [`Settings: ${override ? `${override.minimumConfidence * 100}% / ${override.acceptanceMs} ms` : 'each export'}`
    + (Object.keys(args.options).length ? `, options ${JSON.stringify(args.options)}` : ''), '',
    `| | ${args.boards.join(' | ')} |`, `|---|${args.boards.map(() => '---').join('|')}|`]
  for (const [key, title] of [['signs', 'Signs (100)'], ['ixposs', 'IX/POSS (12)'], ['letters', 'Letters (A–Z)'], ['all', 'All']]) {
    lines.push(`| ${title}: correct | ${args.boards.map(b => { const f = report.boards[b].families[key]; return f ? `${f.correct}/${f.intended} (${pct(f.correct, f.intended)})` : '-' }).join(' | ')} |`)
    lines.push(`| ${title}: wrong / missed / extra | ${args.boards.map(b => { const f = report.boards[b].families[key]; return f ? `${f.wrong} / ${f.missed} / ${f.extra}` : '-' }).join(' | ')} |`)
  }
  for (const [key, title] of [['pauses', 'Sentences with pauses: sign error rate'], ['fluent', 'Fluent sentences: sign error rate']])
    lines.push(`| ${title} | ${args.boards.map(b => { const s = report.boards[b].sentences[key]; return s ? `${pct(s.errorRate * s.intended, s.intended)} of ${s.intended}` : 'no runs' }).join(' | ')} |`)
  for (const b of args.boards) {
    lines.push('', `Top confusions (${b}): ` + report.boards[b].topConfusions.map(([pair, n]) => `${pair} ×${n}`).join(', '))
  }
  const text = lines.join('\n')
  console.log('\n' + text)
  if (args.out) fs.writeFileSync(args.out, JSON.stringify(report, null, 1))
  if (args.markdown) fs.writeFileSync(args.markdown, text + '\n')
  console.log('\nreadings', JSON.stringify(predictor.stats()))
}

module.exports = { intendedSigns, tally, summarize, family }
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1 })
