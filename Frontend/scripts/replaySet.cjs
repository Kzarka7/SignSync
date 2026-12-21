// Scores a labelled replay set of Live / Recognition Lab camera exports ("2026-12-17 Live Function Improvement Plan",
// A1 and H3): every export is replayed through Live's recognizer (replayCameraDiagnostics.cjs, readings from the
// running backend) and Live's sentence path (replaySentences.cjs: context decoder, utterance end, grammar), then
// compared with what was meant to be signed.
//
//   node --max-old-space-size=8192 scripts/replaySet.cjs <set.json> [--folder <exports>] [--cache cache.json]
//        [--endpoint ws://localhost:8000/ws/translate] [--latency 50] [--out report.json] [--quiet]
//
// The set file (JSON):
//   { "folder": "<folder of the exports, relative to the set file or absolute>",
//     "items": [ { "file": "<part of the export's file name>", "signer": "P1", "style": "paused",
//                  "expect": "IX-2 SAD WHY | IX-1 GOOD" }, ... ] }
//   - expect: the intended signs, as the model labels them; signs separated by spaces, sentences by |.
//   - style:  single | paused | fluent | fingerspelling | lookalike (free text; the report groups by it).
//             paused vs fluent is the split the continuous-signing section asked for (H3).
//   - text (optional): the intended English sentences, separated by |, compared without case and punctuation.
//
// Prints, overall and per style and signer:
//   - sign accuracy        correct / intended (edit-distance alignment of accepted signs to the intended ones)
//   - sign error rate      (wrong + missed + extra) / intended
//   - sentence exact match intended sentences whose replayed utterance has exactly the intended signs
//   - sentence end delay   median and slowest 10% time from the last confirmed sign to the finished sentence
// and the most frequent confusions (intended → recognized), which feed B1 / H1.
// Local developer tooling: reads exports and asks the backend for readings; changes nothing.
const fs = require('node:fs')
const path = require('node:path')
const { replay, align, createPredictor } = require('./replayCameraDiagnostics.cjs')
const { simulate } = require('./replaySentences.cjs')
const load = require('./loadTypeScript.cjs')

const root = path.resolve(__dirname, '..')
const { UTTERANCE_END_SETTINGS } = load(path.join(root, 'src/services/nlp/utteranceEnd.ts'))

const HANDS_DOWN_STATES = new Set(['hands-missing', 'no-hands'])

function parseArgs(argv) {
  const args = { set: null, folder: null, endpoint: 'ws://localhost:8000/ws/translate', latency: 50, cache: null, out: null, quiet: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--folder') args.folder = argv[++i]
    else if (a === '--endpoint') args.endpoint = argv[++i]
    else if (a === '--latency') args.latency = Number(argv[++i])
    else if (a === '--cache') args.cache = argv[++i]
    else if (a === '--out') args.out = argv[++i]
    else if (a === '--quiet') args.quiet = true
    else args.set = a
  }
  return args
}

const parseSentences = text => String(text ?? '').split('|').map(s => s.trim()).filter(Boolean)
const parseSigns = text => parseSentences(text).map(s => s.split(/\s+/))
const normalizeText = text => String(text).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim()

// Reads and checks a set file; returns its items with each export's full path.
function readSet(file, folderOverride) {
  const set = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''))
  const folder = folderOverride ?? path.resolve(path.dirname(file), set.folder ?? '.')
  if (!Array.isArray(set.items) || !set.items.length) throw Error(file + ': no items')
  const names = fs.readdirSync(folder).filter(f => /\.json$/.test(f))
  return set.items.map((item, index) => {
    if (!item.file || !item.expect) throw Error(`${file}: item ${index + 1} needs "file" and "expect"`)
    const matches = names.filter(name => name.includes(item.file))
    if (matches.length !== 1) throw Error(`${file}: item ${index + 1} "${item.file}" matches ${matches.length} exports in ${folder}`)
    const expect = parseSigns(item.expect), text = item.text ? parseSentences(item.text) : null
    if (text && text.length !== expect.length) throw Error(`${file}: item ${index + 1} has ${expect.length} sentences in "expect" but ${text.length} in "text"`)
    return { path: path.join(folder, matches[0]), file: matches[0], signer: item.signer ?? '?', style: item.style ?? '?', expect, text }
  })
}

// The replayed run in the shape replaySentences.simulate reads.
function runFromReplay(result) {
  const open = new Map(), segments = []
  for (const event of result.segmentationEvents) {
    if (event.type === 'start') open.set(event.segmentId, event.timestampMs)
    else if (open.has(event.segmentId)) { segments.push({ start: open.get(event.segmentId), end: event.timestampMs, type: event.type }); open.delete(event.segmentId) }
  }
  return { signs: result.transcript, segments, durationMs: result.durationMs,
    tracking: result.trackingEvents.map(event => ({ t: event.timestampMs, down: HANDS_DOWN_STATES.has(event.state) })) }
}

// Intended sentences found, in order, as an utterance with exactly their signs (longest common subsequence).
function exactSentences(utterances, intended, same) {
  const n = utterances.length, m = intended.length
  const d = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    d[i][j] = Math.max(d[i - 1][j], d[i][j - 1], d[i - 1][j - 1] + (same(utterances[i - 1], intended[j - 1]) ? 1 : 0))
  return d[n][m]
}
const sameSigns = (a, b) => a.length === b.length && a.every((label, i) => label === b[i])

// Scores one item from its replayed signs and utterances (pure; tested in tests/replaySet.test.cjs).
function scoreItem(item, labels, utterances) {
  const signs = align(labels, item.expect.flat())
  const sentenceSigns = exactSentences(utterances.map(u => u.confirmed), item.expect, sameSigns)
  const sentenceText = item.text ? exactSentences(utterances.map(u => normalizeText(u.sentence)), item.text.map(normalizeText), (a, b) => a === b) : null
  const delays = utterances.filter(u => u.reason !== 'ended').map(u => u.endMs - u.lastSignMs)
  return { signs, sentences: { intended: item.expect.length, replayed: utterances.length, exact: sentenceSigns, exactText: sentenceText }, delays }
}

const percentile = (values, p) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p / 100 * sorted.length))])
}

function summarize(scored) {
  let intended = 0, correct = 0, wrong = 0, missed = 0, extra = 0, sentences = 0, exact = 0, textIntended = 0, exactText = 0
  const delays = []
  for (const { score } of scored) {
    intended += score.signs.intended; correct += score.signs.correct
    wrong += score.signs.wrong.length; missed += score.signs.missed.length; extra += score.signs.extra.length
    sentences += score.sentences.intended; exact += score.sentences.exact
    if (score.sentences.exactText !== null) { textIntended += score.sentences.intended; exactText += score.sentences.exactText }
    delays.push(...score.delays)
  }
  const rate = (a, b) => b ? +(a / b).toFixed(3) : null
  return { items: scored.length, intendedSigns: intended, correct, wrong, missed, extra,
    signAccuracy: rate(correct, intended), signErrorRate: rate(wrong + missed + extra, intended),
    sentences, exactSentences: exact, sentenceExactMatch: rate(exact, sentences),
    sentenceTextMatch: textIntended ? rate(exactText, textIntended) : null,
    endDelayMs: { n: delays.length, median: percentile(delays, 50), p90: percentile(delays, 90) } }
}

function confusions(scored) {
  const counts = new Map()
  for (const { item, score } of scored) for (const pair of score.signs.wrong) {
    const entry = counts.get(pair) ?? { pair, count: 0, files: new Set() }
    entry.count++; entry.files.add(item.file); counts.set(pair, entry)
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.pair.localeCompare(b.pair)).map(e => ({ ...e, files: [...e.files] }))
}

function groupBy(scored, key) {
  const groups = new Map()
  for (const entry of scored) groups.set(entry.item[key], [...(groups.get(entry.item[key]) ?? []), entry])
  return Object.fromEntries([...groups].sort(([a], [b]) => a.localeCompare(b)).map(([name, list]) => [name, summarize(list)]))
}

function report(scored) {
  return { overall: summarize(scored), byStyle: groupBy(scored, 'style'), bySigner: groupBy(scored, 'signer'), confusions: confusions(scored) }
}

function printTable(title, rows) {
  const pct = v => v === null ? '   –' : `${Math.round(v * 100)}%`.padStart(4)
  const ms = v => v === null ? '    –' : String(v).padStart(5)
  console.log(`\n${title}`)
  console.log('  ' + 'group'.padEnd(16) + 'items  signs  accuracy  error rate  sentences  exact   end delay median / p90 ms')
  for (const [name, s] of rows) console.log('  ' + name.padEnd(16) + String(s.items).padStart(5) + String(s.intendedSigns).padStart(7)
    + pct(s.signAccuracy).padStart(10) + pct(s.signErrorRate).padStart(12) + String(s.sentences).padStart(11) + pct(s.sentenceExactMatch).padStart(7)
    + `   ${ms(s.endDelayMs.median)} / ${ms(s.endDelayMs.p90)}`)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!args.set) throw Error('Usage: node scripts/replaySet.cjs <set.json> [--folder <exports>] [--cache cache.json] [--out report.json] (see the header)')
  if (typeof WebSocket === 'undefined') throw Error('Use Node.js 22 or newer for the built-in WebSocket client.')
  const items = readSet(args.set, args.folder)
  const cache = new Map(args.cache && fs.existsSync(args.cache) ? Object.entries(JSON.parse(fs.readFileSync(args.cache, 'utf8'))) : [])
  const predictor = createPredictor(args.endpoint, cache)
  const scored = []
  try {
    for (const item of items) {
      const data = JSON.parse(fs.readFileSync(item.path, 'utf8').replace(/^﻿/, ''))
      if (data.format !== 'signsync-continuous-diagnostics' || data.recognitionMode !== 'segmented' || !Array.isArray(data.frames))
        throw Error(item.file + ': expected a segmented camera diagnostics export')
      const result = await replay(data, predictor, args.latency, {})
      const labels = result.transcript.map(t => t.label)
      const utterances = simulate(runFromReplay(result), UTTERANCE_END_SETTINGS, true, { allowDrops: true })
      const score = scoreItem(item, labels, utterances)
      scored.push({ item, score, labels, utterances: utterances.map(u => ({ signs: u.confirmed, kept: u.signs.map(s => s.label), sentence: u.sentence, reason: u.reason, delayMs: Math.round(u.endMs - u.lastSignMs) })) })
      if (!args.quiet) {
        console.log(`\n== ${item.file}  (${item.signer}, ${item.style})`)
        console.log('   intended:  ' + item.expect.map(s => s.join(' ')).join(' | '))
        console.log('   replayed:  ' + utterances.map(u => u.confirmed.join(' ')).join(' | '))
        console.log('   sentences: ' + utterances.map(u => u.sentence).join(' | '))
        const s = score.signs
        console.log(`   signs correct ${s.correct}/${s.intended}, wrong [${s.wrong.join(' ')}], missed [${s.missed.join(' ')}], extra [${s.extra.join(' ')}];`
          + ` sentences exact ${score.sentences.exact}/${score.sentences.intended}`)
      }
      if (args.cache) fs.writeFileSync(args.cache, JSON.stringify(Object.fromEntries(cache)))
    }
  } finally { predictor.close() }
  const result = report(scored)
  printTable('Overall', [['all', result.overall]])
  printTable('By style (paused vs fluent = hand-off H3)', Object.entries(result.byStyle))
  printTable('By signer', Object.entries(result.bySigner))
  console.log('\nMost frequent confusions (intended→recognized)')
  for (const c of result.confusions.slice(0, 10)) console.log(`  ${String(c.count).padStart(3)}  ${c.pair}   ${c.files.join(', ')}`)
  if (!result.confusions.length) console.log('  none')
  console.log('\nbackend calls', JSON.stringify(predictor.stats()))
  if (args.out) fs.writeFileSync(args.out, JSON.stringify({ ...result, items: scored.map(({ item, score, labels, utterances }) =>
    ({ file: item.file, signer: item.signer, style: item.style, intended: item.expect, replayed: labels, utterances, score })) }, null, 1))
}

module.exports = { runFromReplay, readSet, scoreItem, summarize, confusions, report, exactSentences, parseSigns }
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1 })
