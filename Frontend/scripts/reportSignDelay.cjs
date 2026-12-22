// How long after a sign the word appears, from Recognition Lab or Live camera diagnostic exports
// ("2026-12-17 Live Function Improvement Plan", C7). Run next to reportCameraPerformance.cjs.
//
//   node --max-old-space-size=8192 scripts/reportSignDelay.cjs <export.json | folder> [...] [--json out.json]
//
// For each word in the transcript, the window that emitted it and its gesture segment are found, and the wait is
// split into parts (all in ms, from the export's own clock):
//   - movement → word: from the segment start (movement seen) to the word. Includes the sign itself.
//   - first seen → word: from the first window in that segment that already read this sign to the word. This is
//     the confirmation wait: the part tuning can shorten.
//   - window → word: from the emitting window's end to the word (inference, acceptance and the transcript).
//   - word → segment end: how long the movement went on after the word. Positive means the word came while the
//     hand was still signing, so "delay after the end of the sign" is zero for that word.
//   - end of sign → word: that delay itself (0 when the word came first). The number the C5/C7 target is about.
// Local developer tooling: reads exports, changes nothing.
const fs = require('node:fs')
const path = require('node:path')
const exportFiles = require('./cameraExportFiles.cjs')

function analyzeExport(data) {
  const rows = data.rows ?? []
  const segments = data.segmentationEvents ?? []
  const words = []
  for (const entry of data.transcript ?? []) {
    const emitted = rows.filter(row => row.emit && row.prediction?.label === entry.label && row.decisionMs <= entry.decisionMs).at(-1)
    if (!emitted) { words.push({ label: entry.label, at: entry.decisionMs, matched: false }); continue }
    const first = rows.find(row => row.segmentId === emitted.segmentId && row.prediction?.label === entry.label) ?? emitted
    const start = segments.find(e => e.segmentId === emitted.segmentId && e.type === 'start')
    const end = segments.find(e => e.segmentId === emitted.segmentId && e.type !== 'start')
    words.push({
      label: entry.label, at: entry.decisionMs, matched: true,
      movementToWord: start ? entry.decisionMs - start.timestampMs : null,
      firstSeenToWord: entry.decisionMs - first.decisionMs,
      windowToWord: entry.decisionMs - emitted.decisionMs,
      wordToSegmentEnd: end ? end.timestampMs - entry.decisionMs : null,
      endToWord: end ? Math.max(0, entry.decisionMs - end.timestampMs) : null,
    })
  }
  return { words }
}

const PARTS = [['movementToWord', 'movement → word'], ['firstSeenToWord', 'first seen → word'],
  ['windowToWord', 'window → word'], ['wordToSegmentEnd', 'word → segment end'], ['endToWord', 'end of sign → word']]
const quantile = (values, q) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]
}

function summarize(words) {
  const matched = words.filter(w => w.matched)
  const parts = Object.fromEntries(PARTS.map(([key]) => {
    const values = matched.map(w => w[key]).filter(v => v !== null)
    return [key, { median: quantile(values, .5), p90: quantile(values, .9), n: values.length }]
  }))
  const ends = matched.map(w => w.wordToSegmentEnd).filter(v => v !== null)
  return { words: words.length, matched: matched.length, beforeSegmentEnd: ends.filter(v => v > 0).length, segmentEnds: ends.length, parts }
}

function print(name, summary) {
  console.log(`\n${name}`)
  console.log(`  ${summary.words} words (${summary.matched} matched to a window); `
    + `${summary.beforeSegmentEnd} of ${summary.segmentEnds} appeared while the hand was still moving`)
  for (const [key, label] of PARTS) {
    const { median, p90 } = summary.parts[key]
    console.log(`  ${label.padEnd(20)} median ${median === null ? '-' : Math.round(median)} ms, slowest 10% ${p90 === null ? '-' : Math.round(p90)} ms`)
  }
}

if (require.main === module) {
  const args = process.argv.slice(2)
  const jsonAt = args.indexOf('--json')
  const jsonOut = jsonAt >= 0 ? args.splice(jsonAt, 2)[1] : null
  const files = exportFiles(args)
  if (!files.length) { console.error('Usage: node scripts/reportSignDelay.cjs <export.json | folder> [...] [--json out.json]'); process.exit(1) }
  const all = [], out = []
  for (const file of files) {
    const { words } = analyzeExport(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')))
    const summary = summarize(words)
    print(path.basename(file), summary)
    all.push(...words)
    out.push({ file: path.basename(file), ...summary, words })
  }
  if (out.length > 1) print(`All ${out.length} exports`, summarize(all))
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ exports: out }, null, 1))
}

module.exports = { analyzeExport, summarize }
