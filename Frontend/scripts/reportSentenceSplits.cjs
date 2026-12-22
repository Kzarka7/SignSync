// Plan D3 ("2026-12-17 Live Function Improvement Plan"): how often Live cuts a sentence too early (split) or joins two
// sentences into one (merged), and how that changes with the sentence-end waits (UTTERANCE_END_SETTINGS).
//
//   node --max-old-space-size=8192 scripts/reportSentenceSplits.cjs <manifest.json> [more manifests]
//        [--skip <part of a group name>] [--cache readings.json] [--endpoint ws://localhost:8000/ws/translate] [--out r.json]
//
// Manifests use the recognition-test format (scripts/recognition-tests/runs-2026-12-18.json, the nightly live_eval
// a1_auto.json): { root, groups: [ { name, signer, style, kind: "sentences", files: [...], intended: "A B | C D" } ] }.
// Only "sentences" groups are used. The files of a group are played one after another; a new file always starts a
// new sentence.
//
// Every recording is replayed once (readings from the running backend, or the cache); then the sentence-end
// detector runs on it with each variant of the waits. Scoring is by sign alignment, so it holds for any signer:
//   - correctly recognized signs are matched to the intended ones (edit-distance alignment);
//   - two neighbouring matched signs of the same intended sentence in different utterances = a split;
//   - two neighbouring matched signs of different intended sentences in the same utterance = a merge;
//   - a sentence is wrong when a split falls inside it or a merge joins it to its neighbour.
// It also prints the pauses the signer left inside sentences and between them, which is the margin a slower or faster
// signer has before the waits go wrong. Recordings with repeated attempts of a sentence score less reliably (the
// alignment keeps one attempt). --detail <variant name> prints the per-group lines for that variant. Local developer
// tooling: changes nothing.
const fs = require('node:fs')
const path = require('node:path')
const { replay, createPredictor, createLocalPredictor } = require('./replayCameraDiagnostics.cjs')
const { simulate } = require('./replaySentences.cjs')
const { runFromReplay } = require('./replaySet.cjs')
const load = require('./loadTypeScript.cjs')

const root = path.resolve(__dirname, '..')
const { UTTERANCE_END_SETTINGS } = load(path.join(root, 'src/services/nlp/utteranceEnd.ts'))
const { parseState } = load(path.join(root, 'src/services/nlp/signsToText.ts'))

// Pairs (got index, want index) of the correctly recognized signs in an edit-distance alignment. Wrong signs are left
// out: a wrong sign at a sentence edge could belong to either side.
function alignPairs(got, want) {
  const n = got.length, m = want.length
  const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => i + j))
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (got[i - 1] === want[j - 1] ? 0 : 1))
  const pairs = []
  let i = n, j = m
  while (i > 0 && j > 0) {
    if (d[i][j] === d[i - 1][j - 1] + (got[i - 1] === want[j - 1] ? 0 : 1)) { if (got[i - 1] === want[j - 1]) pairs.push([i - 1, j - 1]); i--; j-- }
    else if (d[i][j] === d[i - 1][j] + 1) i--
    else j--
  }
  return pairs.reverse()
}

// utterances: recognized signs per utterance, in order. expect: intended signs per sentence, in order.
function boundaryErrors(utterances, expect) {
  const got = utterances.flatMap((signs, u) => signs.map(label => ({ label, u })))
  const want = expect.flatMap((signs, s) => signs.map(label => ({ label, s })))
  const pairs = alignPairs(got.map(g => g.label), want.map(w => w.label))
  let splits = 0, merges = 0
  const wrong = new Set(), judged = new Set(pairs.map(([, j]) => want[j].s))
  for (let k = 1; k < pairs.length; k++) {
    const [gi0, wi0] = pairs[k - 1], [gi1, wi1] = pairs[k]
    const sameSentence = want[wi0].s === want[wi1].s, sameUtterance = got[gi0].u === got[gi1].u
    if (sameSentence && !sameUtterance) { splits++; wrong.add(want[wi1].s) }
    if (!sameSentence && sameUtterance) { merges++; wrong.add(want[wi0].s); wrong.add(want[wi1].s) }
  }
  return { sentences: expect.length, judged: judged.size, splits, merges, wrong: wrong.size }
}

// Pauses between neighbouring matched signs (from one sign's decision to the next), inside and between sentences.
// Signs carry the recording they came from (file); pairs from two recordings are skipped (each has its own clock).
function pauses(signs, expect) {
  const want = expect.flatMap((labels, s) => labels.map(label => ({ label, s })))
  const pairs = alignPairs(signs.map(sign => sign.label), want.map(w => w.label))
  const inside = [], between = []
  for (let k = 1; k < pairs.length; k++) {
    const a = signs[pairs[k - 1][0]], b = signs[pairs[k][0]]
    if ((a.file ?? 0) !== (b.file ?? 0)) continue
    const gap = b.decisionMs - a.decisionMs
    ;(want[pairs[k][1]].s === want[pairs[k - 1][1]].s ? inside : between).push(gap)
  }
  return { inside, between }
}

function readManifest(file, skip = []) {
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  const base = manifest.root ? path.resolve(path.dirname(file), manifest.root) : path.dirname(file)
  return manifest.groups
    .filter(group => group.kind === 'sentences' && !skip.some(part => group.name.includes(part)))
    .map(group => ({
      name: group.name, signer: group.signer ?? '?', style: group.style ?? '?',
      files: group.files.map(f => path.resolve(base, f)),
      expect: group.intended.split('|').map(s => s.trim().split(/\s+/).filter(Boolean)).filter(s => s.length),
    }))
}

// Wait variants around the current settings. Each changes one wait, so its effect is readable on its own.
function variants(base = UTTERANCE_END_SETTINGS) {
  const list = [['current', base]]
  for (const ms of [1000, 1500, 2500, 3000]) list.push([`singleSignWait ${ms}`, { ...base, singleSignWaitMs: ms }])
  for (const ms of [500, 900, 1000, 1200, 1500]) list.push([`handsDown ${ms}`, { ...base, handsDownMs: ms }])
  for (const f of [.75, 1.25, 1.5]) list.push([`pauses x${f}`, { ...base, pauseTerminalMs: Math.round(base.pauseTerminalMs * f),
    pauseCompleteMs: Math.round(base.pauseCompleteMs * f), pauseIncompleteMs: Math.round(base.pauseIncompleteMs * f) }])
  // Late join (an idea, not in Live): an unfinished sentence takes in the next one when its first sign comes soon.
  for (const ms of [1500, 2500, 3500]) list.push([`900 + late join ${ms}`, { ...base, handsDownMs: 900, lateJoinMs: ms }])
  return list
}

// Plan D3 idea: a sentence that ended unfinished (hands down or a pause, and not a whole answer or question by
// parseState) is joined with the next utterance when that one's first sign comes within joinMs of the end.
// Judged by grammar and time only, nothing about the signer.
function lateJoin(utterances, joinMs, state = labels => parseState(labels)) {
  const joined = []
  for (const u of utterances) {
    const prev = joined.at(-1)
    if (prev && joinMs && prev.reason !== 'ended' && state(prev.labels) !== 'terminal' && u.firstSignMs - prev.endMs <= joinMs) {
      joined[joined.length - 1] = { ...u, firstSignMs: prev.firstSignMs, labels: [...prev.labels, ...u.labels], confirmed: [...prev.confirmed, ...u.confirmed] }
    } else joined.push(u)
  }
  return joined
}

const utterancesOf = (run, settings) => lateJoin(simulate(run, settings, true, { allowDrops: true }), settings.lateJoinMs ?? 0)

function scoreGroup(group, runs, settings) {
  const utterances = runs.flatMap(run => utterancesOf(run, settings))
  // How long Live waited after the last sign before ending a sentence (the cost of a longer wait).
  const delays = utterances.filter(u => u.reason !== 'ended').map(u => u.endMs - u.lastSignMs)
  return { ...boundaryErrors(utterances.map(u => u.confirmed), group.expect), delays }
}

function add(total, part) {
  for (const key of ['sentences', 'judged', 'splits', 'merges', 'wrong']) total[key] = (total[key] ?? 0) + part[key]
  return total
}

const percentile = (values, p) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p / 100 * sorted.length))])
}

function parseArgs(argv) {
  const args = { manifests: [], skip: [], cache: null, endpoint: 'ws://localhost:8000/ws/translate', out: null, detail: 'current' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--skip') args.skip.push(argv[++i])
    else if (a === '--local') args.local = true
    else if (a === '--cache') args.cache = argv[++i]
    else if (a === '--endpoint') args.endpoint = argv[++i]
    else if (a === '--out') args.out = argv[++i]
    else if (a === '--detail') args.detail = argv[++i]
    else args.manifests.push(a)
  }
  return args
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!args.manifests.length) throw Error('Usage: node scripts/reportSentenceSplits.cjs <manifest.json> [...] [--skip <group>] [--cache c.json] (see the header)')
  const groups = args.manifests.flatMap(file => readManifest(file, args.skip))
  const cache = new Map(args.cache && fs.existsSync(args.cache) ? Object.entries(JSON.parse(fs.readFileSync(args.cache, 'utf8'))) : [])
  const predictor = args.local ? createLocalPredictor(cache) : createPredictor(args.endpoint, cache)
  const replayed = []
  try {
    for (const group of groups) {
      const runs = []
      for (const file of group.files) {
        const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
        runs.push(runFromReplay(await replay(data, predictor, 50, {})))
        if (args.cache) fs.writeFileSync(args.cache, JSON.stringify(Object.fromEntries(cache)))
      }
      replayed.push({ group, runs })
    }
  } finally { predictor.close() }

  const gaps = { inside: [], between: [] }
  for (const { group, runs } of replayed) {
    const { inside, between } = pauses(runs.flatMap((run, file) => run.signs.map(sign => ({ ...sign, file }))), group.expect)
    gaps.inside.push(...inside); gaps.between.push(...between)
  }
  console.log(`\nPauses from one sign to the next (ms): inside a sentence median ${percentile(gaps.inside, 50)}, p90 ${percentile(gaps.inside, 90)}, slowest ${percentile(gaps.inside, 100)}`
    + ` (${gaps.inside.length}); between sentences fastest ${percentile(gaps.between, 0)}, p10 ${percentile(gaps.between, 10)}, median ${percentile(gaps.between, 50)} (${gaps.between.length})`)

  const rows = variants().map(([name, settings]) => {
    const byStyle = {}, total = {}, delays = []
    for (const { group, runs } of replayed) {
      const score = scoreGroup(group, runs, settings)
      add(total, score); add(byStyle[group.style] ??= {}, score); delays.push(...score.delays)
    }
    return { name, settings, total, byStyle, delayMedian: percentile(delays, 50), delayP90: percentile(delays, 90) }
  })
  const styles = Object.keys(rows[0].byStyle)
  console.log('\n' + 'variant'.padEnd(22) + 'wrong sentences'.padStart(17) + 'splits'.padStart(8) + 'merges'.padStart(8) + 'end wait med/p90'.padStart(18) + styles.map(s => s.padStart(14)).join(''))
  for (const row of rows) {
    const t = row.total
    console.log(row.name.padEnd(22) + `${t.wrong}/${t.judged} (${(100 * t.wrong / Math.max(1, t.judged)).toFixed(1)}%)`.padStart(17)
      + String(t.splits).padStart(8) + String(t.merges).padStart(8) + `${row.delayMedian} / ${row.delayP90}`.padStart(18)
      + styles.map(s => `${row.byStyle[s].wrong}/${row.byStyle[s].judged}`.padStart(14)).join(''))
  }
  const detail = rows.find(row => row.name === args.detail) ?? rows[0]
  console.log(`\nPer group, ${detail.name}`)
  for (const { group, runs } of replayed) {
    const score = scoreGroup(group, runs, detail.settings)
    const utterances = runs.flatMap(run => utterancesOf(run, detail.settings).map(u => u.confirmed.join(' ')))
    console.log(`  ${group.name}: wrong ${score.wrong}/${score.judged}, splits ${score.splits}, merges ${score.merges}`)
    console.log(`     intended: ${group.expect.map(s => s.join(' ')).join(' | ')}`)
    console.log(`     replayed: ${utterances.join(' | ')}`)
  }
  if (args.out) fs.writeFileSync(args.out, JSON.stringify({ gaps, rows: rows.map(({ name, total, byStyle, delayMedian, delayP90 }) => ({ name, total, byStyle, delayMedian, delayP90 })) }, null, 1))
}

module.exports = { alignPairs, boundaryErrors, pauses, readManifest, variants, lateJoin }
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1 })
