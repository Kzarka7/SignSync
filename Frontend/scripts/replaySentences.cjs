// Offline replay of Recognition Lab camera exports through Live's sentence path
// (contextDecoder + utteranceEnd + the grammar), with the recorded timing:
// confirmed signs at their decision time, hands down/up from the tracking events.
//
//   node --max-old-space-size=6144 scripts/replaySentences.cjs <folder of signsync-camera-diagnostics-*.json> [--out result.json]
//
// Local developer tooling: reads exports, changes nothing. The 2026-12-13 joint v3 runs are vocabulary drills
// (each sign ~5 times), so the "reference" label of a sign is the most common label among its 5 neighbours
// (the drill item); that is a proxy, not an annotation.
const fs = require('node:fs')
const path = require('node:path')
const load = require('./loadTypeScript.cjs')

const root = path.resolve(__dirname, '..')
const { decodeSigns, GREETING_SIGNS } = load(path.join(root, 'src/services/nlp/contextDecoder.ts'))
const { createUtteranceEndDetector, UTTERANCE_END_SETTINGS } = load(path.join(root, 'src/services/nlp/utteranceEnd.ts'))
const { parseState } = load(path.join(root, 'src/services/nlp/signsToText.ts'))
const { signsToSentenceDetailed } = load(path.join(root, 'src/services/speech/signSpeech.ts'))

const HANDS_DOWN_STATES = new Set(['hands-missing', 'no-hands'])

function readRun(file) {
  const report = JSON.parse(fs.readFileSync(file, 'utf8'))
  const top3 = new Map(report.rows.filter(row => row.prediction).map(row => [row.requestId, row.prediction.top3]))
  const signs = report.transcript.map(entry => ({ requestId: entry.requestId, label: entry.label, score: entry.score,
    decisionMs: entry.decisionMs, alternatives: entry.alternatives ?? top3.get(entry.requestId) ?? [] }))
  const tracking = report.trackingEvents.map(event => ({ t: event.timestampMs, down: HANDS_DOWN_STATES.has(event.state) }))
  // Gesture segments (a sign being made): start -> complete/discard.
  const open = new Map(), segments = []
  for (const event of report.segmentationEvents) {
    if (event.type === 'start') open.set(event.segmentId, event.timestampMs)
    else if (open.has(event.segmentId)) { segments.push({ start: open.get(event.segmentId), end: event.timestampMs, type: event.type }); open.delete(event.segmentId) }
  }
  return { name: path.basename(file).replace(/^signsync-camera-diagnostics-|\.json$/g, ''), model: report.modelMode, signs, tracking, segments,
    durationMs: report.frames.at(-1)?.timestamp ?? 0 }
}

// The drill item each sign belongs to: the most common label among it and its 2 neighbours each side.
function referenceLabels(signs) {
  return signs.map((_, index) => {
    const counts = new Map()
    for (let j = Math.max(0, index - 2); j <= Math.min(signs.length - 1, index + 2); j++) counts.set(signs[j].label, (counts.get(signs[j].label) ?? 0) + 1)
    const best = Math.max(...counts.values())
    return counts.get(signs[index].label) === best ? signs[index].label : [...counts].find(([, n]) => n === best)[0]
  })
}

// holdWhileSigning false = the first version (pause counted from each confirmation).
// allowDrops: the finished sentence may leave out doubtful signs, as Live does (useSignedUtterance.ts).
function simulate(run, settings, holdWhileSigning = true, { allowDrops = false } = {}) {
  let now = 0, id = 0
  const timers = new Map()
  const clock = { setTimeout: (callback, ms) => { timers.set(++id, { at: now + ms, callback }); return id }, clearTimeout: handle => timers.delete(handle) }
  const fireUntil = t => {
    for (;;) {
      const next = [...timers.entries()].filter(([, timer]) => timer.at <= t).sort((a, b) => a[1].at - b[1].at)[0]
      if (!next) break
      timers.delete(next[0]); now = next[1].at; next[1].callback()
    }
    now = Math.max(now, t)
  }
  const utterances = []
  let current = [], decoded = { signs: [], labels: [] }, greeted = false
  const detector = createUtteranceEndDetector({ settings, timers: clock, classify: () => parseState(decoded.labels),
    onEnd: reason => {
      const final = allowDrops && current.length ? decodeSigns(current, { signerGreeted: greeted }, { allowDrops: true }) : decoded
      const lastSignMs = current.at(-1)?.decisionMs ?? now
      if (!final.signs.length) { current = []; decoded = { signs: [], labels: [] }; return }
      utterances.push({ signs: final.signs, labels: final.labels, reason, firstSignMs: current[0]?.decisionMs ?? now, lastSignMs, endMs: now, confirmed: current.map(sign => sign.label),
        sentence: signsToSentenceDetailed(final.labels, 'en').text })
      if (GREETING_SIGNS.has(final.signs[0]?.reading)) greeted = true
      current = []; decoded = { signs: [], labels: [] }
    } })
  const events = [...run.signs.map(sign => ({ t: sign.decisionMs, sign })), ...run.tracking.map(track => ({ t: track.t, down: track.down })),
    ...(holdWhileSigning ? run.segments.flatMap(seg => [{ t: seg.start, signing: true }, { t: seg.end, signing: false }]) : [])]
    .sort((a, b) => a.t - b.t)
  for (const event of events) {
    fireUntil(event.t)
    if (event.sign) {
      current.push(event.sign)
      decoded = decodeSigns(current, { signerGreeted: greeted })
      detector.signAdded()
    } else if ('signing' in event) detector.setSigning(event.signing)
    else detector.setHandsDown(event.down)
  }
  fireUntil(run.durationMs + 10000)
  detector.end()
  return utterances
}

const percentile = (values, p) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p / 100 * sorted.length))])
}
const stats = values => ({ n: values.length, p25: percentile(values, 25), p50: percentile(values, 50), p75: percentile(values, 75), p90: percentile(values, 90) })

// Signing pace: gaps between consecutive confirmed signs, split by whether the hands went down in between (>= 300 ms).
function pace(run) {
  const handsUp = [], handsDown = [], toHandsDown = []
  run.signs.forEach((sign, index) => {
    const downs = []
    let downAt = null
    for (const track of run.tracking) {
      if (track.down && downAt === null) downAt = track.t
      else if (!track.down && downAt !== null) { downs.push([downAt, track.t]); downAt = null }
    }
    if (downAt !== null) downs.push([downAt, Infinity])
    const firstDown = downs.find(([start, end]) => start >= sign.decisionMs - 200 && end - start >= 300 && start - sign.decisionMs < 4000)
    if (firstDown) toHandsDown.push(Math.max(0, firstDown[0] - sign.decisionMs))
    const next = run.signs[index + 1]
    if (!next) return
    const gap = next.decisionMs - sign.decisionMs
    const wentDown = downs.some(([start, end]) => start < next.decisionMs && end > sign.decisionMs && Math.min(end, next.decisionMs) - Math.max(start, sign.decisionMs) >= 300)
    ;(wentDown ? handsDown : handsUp).push(gap)
  })
  const rest = []
  const withSign = run.segments.filter(seg => run.signs.some(sign => sign.decisionMs >= seg.start - 50 && sign.decisionMs <= seg.end + 1500))
  withSign.forEach((seg, i) => { const next = withSign[i + 1]; if (next && next.start - seg.end < 6000) rest.push(next.start - seg.end) })
  return { handsUp, handsDown, toHandsDown, rest }
}

function decoderChanges(run, utterances, reference) {
  const index = new Map(run.signs.map((sign, i) => [sign.requestId, i]))
  const changes = []
  for (const utterance of utterances) {
    for (const sign of utterance.signs) {
      if (sign.reading === sign.label) continue
      const truth = reference[index.get(sign.requestId)]
      const kind = sign.label === truth && sign.reading !== truth ? 'harm' : sign.label !== truth && sign.reading === truth ? 'fix' : 'other'
      changes.push({ run: run.name, recognized: sign.label, reading: sign.reading, reference: truth, decodedBy: sign.decodedBy, kind,
        utterance: utterance.signs.map(s => s.label).join(' ') })
    }
  }
  return changes
}

function summarize(runs, settings, holdWhileSigning = true) {
  let signs = 0, count = 0, merges = 0, multi = 0
  const reasons = {}, latency = [], sizes = []
  for (const run of runs) {
    const reference = referenceLabels(run.signs)
    const index = new Map(run.signs.map((sign, i) => [sign.requestId, i]))
    for (const utterance of simulate(run, settings, holdWhileSigning)) {
      count++; signs += utterance.signs.length; sizes.push(utterance.signs.length)
      reasons[utterance.reason] = (reasons[utterance.reason] ?? 0) + 1
      if (utterance.reason !== 'ended') latency.push(utterance.endMs - utterance.lastSignMs)
      if (utterance.signs.length > 1) multi++
      if (new Set(utterance.signs.map(sign => reference[index.get(sign.requestId)])).size > 1) merges++
    }
  }
  return { utterances: count, signsPerUtterance: +(signs / count).toFixed(2), multiSignUtterances: multi, crossItemMerges: merges,
    endLatencyMs: stats(latency), reasons }
}

function main() {
  const args = process.argv.slice(2)
  const folder = args.find(arg => !arg.startsWith('--'))
  const outIndex = args.indexOf('--out')
  if (!folder) { console.error('usage: replaySentences.cjs <folder> [--out result.json]'); process.exit(1) }
  const files = fs.readdirSync(folder).filter(name => /^signsync-camera-diagnostics-.*\.json$/.test(name)).sort()
  const runs = files.map(name => { const run = readRun(path.join(folder, name)); process.stderr.write(`read ${run.name}: ${run.signs.length} signs\n`); return run })

  const handsUpGaps = [], handsDownGaps = [], toHandsDown = [], rest = []
  let changes = [], examples = []
  for (const run of runs) {
    const p = pace(run)
    handsUpGaps.push(...p.handsUp); handsDownGaps.push(...p.handsDown); toHandsDown.push(...p.toHandsDown); rest.push(...p.rest)
    const utterances = simulate(run, UTTERANCE_END_SETTINGS)
    changes.push(...decoderChanges(run, utterances, referenceLabels(run.signs)))
    examples.push(...utterances.filter(u => u.signs.length > 1).slice(0, 3).map(u => ({ run: run.name, signs: u.signs.map(s => s.label).join(' '),
      readings: u.signs.map(s => s.reading).join(' '), sentence: u.sentence, reason: u.reason })))
  }

  const grid = []
  for (const handsDownMs of [500, 700, 1000]) {
    for (const pauseCompleteMs of [800, 1200, 1600, 2000]) {
      const settings = { ...UTTERANCE_END_SETTINGS, handsDownMs, pauseCompleteMs, pauseTerminalMs: Math.min(UTTERANCE_END_SETTINGS.pauseTerminalMs, pauseCompleteMs) }
      grid.push({ handsDownMs, pauseCompleteMs, ...summarize(runs, settings) })
    }
  }

  const result = {
    runs: runs.map(run => ({ name: run.name, model: run.model, signs: run.signs.length, durationS: Math.round(run.durationMs / 1000) })),
    defaults: UTTERANCE_END_SETTINGS,
    pace: { gapHandsUpMs: stats(handsUpGaps), gapHandsDownMs: stats(handsDownGaps), signToHandsDownMs: stats(toHandsDown), restBetweenSignSegmentsMs: stats(rest) },
    firstVersion: summarize(runs, UTTERANCE_END_SETTINGS, false),
    atDefaults: summarize(runs, UTTERANCE_END_SETTINGS),
    grid,
    decoder: {
      changed: changes.length,
      byKind: changes.reduce((acc, c) => ({ ...acc, [c.kind]: (acc[c.kind] ?? 0) + 1 }), {}),
      byPair: changes.reduce((acc, c) => { const key = `${c.recognized}->${c.reading} (${c.decodedBy}, ${c.kind})`; acc[key] = (acc[key] ?? 0) + 1; return acc }, {}),
      changes,
    },
    examples,
  }
  const text = JSON.stringify(result, null, 2)
  if (outIndex >= 0) fs.writeFileSync(args[outIndex + 1], text)
  console.log(JSON.stringify({ ...result, decoder: { ...result.decoder, changes: undefined } }, null, 2))
}

module.exports = { simulate, readRun }
if (require.main === module) main()
