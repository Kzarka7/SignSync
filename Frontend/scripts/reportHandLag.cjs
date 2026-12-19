// How late the hand landmarks appear when a hand comes into view, and how long they stay after it goes
// ("2026-12-17 Live Function Improvement Plan", C8). Reads Recognition Lab or Live camera diagnostic exports.
//
//   node scripts/reportHandLag.cjs <export.json | folder> [...] [--json out.json]
//
// Exports keep only shoulder-relative coordinates (origin = shoulder midpoint, unit = shoulder width), so the image
// edge is not known. The pose wrist stands in for it: the pose keeps the arm when the hand detector has no hand.
//   - Raised: the pose wrist is above 45% of the way from the shoulders down to the hips (signing space, always in
//     view). Lowered: below 60% (resting). Between the two lines nothing changes (hysteresis).
//   - Entry: the pose wrist goes from lowered to raised. Entry lag = first hand landmarks on that arm minus that pose
//     frame. Exit: raised to lowered. Exit linger = hand landmarks clearing minus that pose frame.
//   - The pose runs every few frames (cameraPerformance.poseStride), so the arm crossed the line somewhere between
//     the previous fresh pose and this one. Each lag is reported as a range: "at least" (from the fresh pose that saw
//     the change) and "at most" (from the fresh pose before it). Negative means the hand detector was first.
//   - A hand run belongs to the arm whose pose wrist is nearer to its wrist on fresh pose frames (majority). A run
//     in the other side's slot at entry is counted as a wrong-side entry.
//   - The overlay's display hold (HAND_OVERLAY_HOLD_MS) is not in the export, so on screen the exit is that much
//     later again.
// Local developer tooling: reads exports, changes nothing.
const fs = require('node:fs')
const path = require('node:path')

const SETTINGS = { raisedFraction: .45, loweredFraction: .6, fallbackHipY: 2.3, mergeGapMs: 250, searchBeforeMs: 1000, searchAfterMs: 2000 }
const SIDES = ['left', 'right']

function analyzeExport(data, settings = SETTINGS) {
  const order = data.featureOrder
  const at = name => { const i = order.indexOf(name); if (i < 0) throw new Error('export has no ' + name); return i }
  const wrist = SIDES.map(s => ({ x: at(`pose.${s}Wrist.x`), y: at(`pose.${s}Wrist.y`) }))
  const hips = [at('pose.leftHip.y'), at('pose.rightHip.y')]
  const hand = SIDES.map(s => ({ present: at(`${s}Hand.present`), x: at(`${s}Hand.wrist.x`), y: at(`${s}Hand.wrist.y`) }))
  const frames = data.frames.filter(f => f.valid)

  // Fresh pose frames: the pose wrists changed since the frame before (the others repeat a cached pose).
  const fresh = []
  let previous = null
  for (const frame of frames) {
    const f = frame.features
    const key = wrist.map(w => f[w.x] + ',' + f[w.y]).join(';')
    if (key !== previous) fresh.push(frame)
    previous = key
  }

  // Hand runs per slot, short dropouts merged.
  const runs = []
  for (const slot of [0, 1]) {
    let run = null
    for (const frame of frames) {
      const present = frame.features[hand[slot].present] === 1
      if (present) {
        if (run && frame.timestamp - run.lastSeen <= settings.mergeGapMs) run.lastSeen = frame.timestamp
        else { if (run) runs.push(run); run = { slot, start: frame.timestamp, lastSeen: frame.timestamp } }
      }
    }
    if (run) runs.push(run)
  }
  const nextAfter = t => frames.find(f => f.timestamp > t)?.timestamp ?? t
  for (const run of runs) {
    run.end = nextAfter(run.lastSeen)
    const votes = [0, 0]
    for (const frame of fresh) {
      if (frame.timestamp < run.start || frame.timestamp > run.lastSeen) continue
      const f = frame.features
      if (f[hand[run.slot].present] !== 1) continue
      const d = wrist.map(w => Math.hypot(f[w.x] - f[hand[run.slot].x], f[w.y] - f[hand[run.slot].y]))
      votes[d[0] <= d[1] ? 0 : 1]++
    }
    run.side = votes[0] === votes[1] ? run.slot : votes[0] > votes[1] ? 0 : 1
  }

  // Arm raise and lower events from fresh poses.
  const events = []
  for (const side of [0, 1]) {
    let state = null, lastFresh = null
    for (const frame of fresh) {
      const f = frame.features
      const hipY = Number.isFinite(f[hips[0]] + f[hips[1]]) && f[hips[0]] + f[hips[1]] > 0 ? (f[hips[0]] + f[hips[1]]) / 2 : settings.fallbackHipY
      const y = f[wrist[side].y]
      const next = y < settings.raisedFraction * hipY ? 'raised' : y > settings.loweredFraction * hipY ? 'lowered' : state
      if (state && next !== state && lastFresh) events.push({ side, type: next === 'raised' ? 'entry' : 'exit', seen: frame.timestamp, before: lastFresh.timestamp })
      state = next
      lastFresh = frame
    }
  }

  const entries = [], exits = []
  for (const event of events.sort((a, b) => a.seen - b.seen)) {
    const mine = runs.filter(run => run.side === event.side)
    if (event.type === 'entry') {
      // Search until this arm is lowered again: a hand found after that belongs to the next raise.
      const lowered = events.find(e => e.side === event.side && e.type === 'exit' && e.seen > event.seen)?.seen ?? Infinity
      const run = mine.filter(r => r.start >= event.before - settings.searchBeforeMs
        && r.start <= Math.min(event.seen + settings.searchAfterMs, lowered) && r.end > event.before)
        .sort((a, b) => a.start - b.start)[0]
      // A hand already tracked through the raise is no entry.
      if (mine.some(r => r.start < event.before - settings.searchBeforeMs && r.end > event.before)) continue
      entries.push(run
        ? { side: SIDES[event.side], at: event.seen, found: true, atLeast: run.start - event.seen, atMost: run.start - event.before, wrongSide: run.slot !== event.side }
        : { side: SIDES[event.side], at: event.seen, found: false })
    } else {
      const run = mine.find(r => r.start <= event.before && r.end > event.before)
      if (!run) continue
      exits.push({ side: SIDES[event.side], at: event.seen, atLeast: run.end - event.seen, atMost: run.end - event.before })
    }
  }

  const span = frames.length > 1 ? frames[frames.length - 1].timestamp - frames[0].timestamp : 0
  return {
    frames: frames.length,
    fps: span ? (frames.length - 1) / (span / 1000) : null,
    poseStride: data.cameraPerformance?.poseStride ?? null,
    freshPoseMs: fresh.length > 1 ? span / (fresh.length - 1) : null,
    handThresholds: data.cameraPerformance?.handThresholds ?? null,
    // Plan C8 Lab option: the wrist-crop second look (runs, hands found, total ms).
    wristCrop: data.cameraPerformance?.wristCrop?.enabled ? data.cameraPerformance.wristCrop : null,
    entries, exits,
  }
}

const quantile = (values, q) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]
}
const ms = v => v === null ? '   -' : String(Math.round(v)).padStart(5)

function summarize(report) {
  const found = report.entries.filter(e => e.found)
  return {
    entries: report.entries.length,
    entriesFound: found.length,
    entryAtLeast: { median: quantile(found.map(e => e.atLeast), .5), p90: quantile(found.map(e => e.atLeast), .9) },
    entryAtMost: { median: quantile(found.map(e => e.atMost), .5), p90: quantile(found.map(e => e.atMost), .9) },
    // Upper bound in frames: the median 'at most' lag (C8 done-when: at most 2 frames).
    entryFrames: report.fps && found.length ? Math.max(0, quantile(found.map(e => e.atMost), .5)) / (1000 / report.fps) : null,
    wrongSide: found.filter(e => e.wrongSide).length,
    exits: report.exits.length,
    exitAtLeast: { median: quantile(report.exits.map(e => e.atLeast), .5), p90: quantile(report.exits.map(e => e.atLeast), .9) },
    exitAtMost: { median: quantile(report.exits.map(e => e.atMost), .5), p90: quantile(report.exits.map(e => e.atMost), .9) },
  }
}

function printSummary(name, report, summary) {
  const t = report.handThresholds
  console.log(`\n${name}`)
  console.log(`  ${report.frames} frames, ${report.fps?.toFixed(1) ?? '?'} fps, fresh pose every ${report.freshPoseMs ? Math.round(report.freshPoseMs) : '?'} ms`
    + (t ? `, hand thresholds detect ${t.minHandDetectionConfidence} / presence ${t.minHandPresenceConfidence} / track ${t.minTrackingConfidence}` : '')
    + (report.wristCrop ? `, wrist crop ${report.wristCrop.runs} runs, ${report.wristCrop.found} hands found, ${Math.round(report.wristCrop.totalMs / Math.max(1, report.wristCrop.runs))} ms each` : ''))
  console.log(`  entries ${summary.entries} (hand found ${summary.entriesFound}, wrong side ${summary.wrongSide})`
    + `   lag ms median at least ${ms(summary.entryAtLeast.median)} / at most ${ms(summary.entryAtMost.median)},`
    + ` p90 ${ms(summary.entryAtLeast.p90)} / ${ms(summary.entryAtMost.p90)}`
    + (summary.entryFrames !== null ? `   (median at most ~${summary.entryFrames.toFixed(1)} frames)` : ''))
  console.log(`  exits   ${summary.exits}`.padEnd(46)
    + `linger ms median at least ${ms(summary.exitAtLeast.median)} / at most ${ms(summary.exitAtMost.median)},`
    + ` p90 ${ms(summary.exitAtLeast.p90)} / ${ms(summary.exitAtMost.p90)}`)
}

if (require.main === module) {
  const args = process.argv.slice(2)
  const jsonAt = args.indexOf('--json')
  const jsonOut = jsonAt >= 0 ? args.splice(jsonAt, 2)[1] : null
  const files = args.flatMap(input => fs.statSync(input).isDirectory()
    ? fs.readdirSync(input).filter(f => /^signsync-camera-diagnostics-.*\.json$/.test(f)).sort().map(f => path.join(input, f)) : [input])
  if (!files.length) { console.error('Usage: node scripts/reportHandLag.cjs <export.json | folder> [...] [--json out.json]'); process.exit(1) }
  const all = { entries: [], exits: [], fps: null }
  const out = []
  for (const file of files) {
    let report
    try { report = analyzeExport(JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))) }
    catch (error) { console.log(`\n${path.basename(file)}\n  skipped: ${error.message}`); continue }
    const summary = summarize(report)
    printSummary(path.basename(file), report, summary)
    all.entries.push(...report.entries); all.exits.push(...report.exits)
    out.push({ file: path.basename(file), ...summary, events: { entries: report.entries, exits: report.exits } })
  }
  if (out.length > 1) printSummary(`All ${out.length} exports`, { frames: out.length, fps: null, freshPoseMs: null, handThresholds: null }, summarize(all))
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ settings: SETTINGS, exports: out }, null, 1))
}

module.exports = { analyzeExport, summarize, SETTINGS }
