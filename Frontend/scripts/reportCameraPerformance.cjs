// Camera frame rate and timing of Live / Recognition Lab camera exports, one column per run
// ("2026-12-17 Live Function Improvement Plan", C2).
//
//   node scripts/reportCameraPerformance.cjs <export.json | folder> [...] [--json report.json]
//
// From the export's cameraPerformance block: capture, detection input, delegates, thread, processed and browser fps,
// hand ms per frame, pose ms per run (pose runs on every poseStride-th frame), slowest frame processing.
// From the recorded frames: fps with 0, 1 and 2 hands detected, fps while signing (inside a gesture segment) and at
// rest, and the longest gaps between processed frames. Battery (start → end of run), GPU name and frames run with the
// one-hand vs two-hand model are shown when the export has them (C1, from 2026-12-17; Live exports have camera timing
// from then on too).
// C9: tracker initialization and grouped call timings are included in the optional JSON report.
// Local developer tooling: reads exports, changes nothing.
const fs = require('node:fs')
const path = require('node:path')

const exportFiles = require('./cameraExportFiles.cjs')

// fps over the frames for which `pick(frame)` holds: frames / the time each took to arrive after the one before.
function fpsWhere(frames, pick) {
  let count = 0, ms = 0
  for (let i = 1; i < frames.length; i++) {
    if (!pick(frames[i], i)) continue
    count++; ms += frames[i].timestamp - frames[i - 1].timestamp
  }
  return ms > 0 ? +(count / (ms / 1000)).toFixed(1) : null
}

// Brave hides both device facts from every page: the GPU name reads "Brave", and the battery always reads charging,
// 100% (exports before 2026-12-22 recorded that as real). Say so instead of printing a wrong power state.
const BRAVE = 'Brave'

// Battery at the start and end of the run (C1): "plugged in 80% → battery 72%".
function batteryText(battery, gpu) {
  if (!battery) return null
  if (gpu === BRAVE) return 'hidden by Brave: note it by hand'
  const one = b => b ? `${b.charging ? 'plugged in' : 'battery'} ${Math.round(b.level * 100)}%` : '?'
  if (!battery.atStart && !battery.atEnd) return 'not available'
  return `${one(battery.atStart)} → ${one(battery.atEnd)}`
}

// Measures one export (pure; tested in tests/reportCameraPerformance.test.cjs).
// Median and slowest 10% (90th percentile) of a list of ms, or null when empty.
function medianAndP90(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!sorted.length) return null
  const at = q => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1) + 0.5))]
  return { median: Math.round(at(0.5)), p90: Math.round(at(0.9)), count: sorted.length }
}

// Quality sweep 19. Use elapsed recording time, including stalls across a
// block boundary. Keep the final partial block for the end-of-session check.
function sessionBlocks(frames) {
  const blockMs = 600000
  const start = frames[0]?.timestamp
  const duration = frames.at(-1)?.timestamp - start
  if (!(duration > blockMs)) return []
  const blocks = Array.from({ length: Math.ceil(duration / blockMs) }, (_, index) => ({
    startMinute: index * 10,
    durationS: Math.min(blockMs, duration - index * blockMs) / 1000,
    intervals: 0,
  }))
  for (let i = 1; i < frames.length; i++) {
    const elapsed = frames[i].timestamp - start
    const index = Math.ceil(elapsed / blockMs) - 1
    if (blocks[index]) blocks[index].intervals++
  }
  return blocks.map(block => ({ ...block, fps: +(block.intervals / block.durationS).toFixed(2) }))
}

function measure(data) {
  const camera = data.cameraPerformance ?? {}
  const frames = data.frames ?? []
  const order = data.featureOrder ?? []
  const left = order.indexOf('leftHand.present'), right = order.indexOf('rightHand.present')
  const hands = frame => (left >= 0 && frame.features?.[left] === 1 ? 1 : 0) + (right >= 0 && frame.features?.[right] === 1 ? 1 : 0)
  const starts = (data.segmentationEvents ?? []).filter(e => e.type === 'start')
  const spans = starts.map(s => [s.timestampMs, (data.segmentationEvents ?? []).find(e => e.type !== 'start' && e.segmentId === s.segmentId)?.timestampMs ?? Infinity])
  const signing = frame => spans.some(([a, b]) => frame.timestamp >= a && frame.timestamp <= b)
  const gaps = frames.slice(1).map((frame, i) => ({ atMs: Math.round(frame.timestamp), gapMs: +(frame.timestamp - frames[i].timestamp).toFixed(1) }))
    .sort((a, b) => b.gapMs - a.gapMs).slice(0, 5)
  const average = camera.averageMs ?? {}
  const durationMs = frames.length > 1 ? frames.at(-1).timestamp - frames[0].timestamp : 0
  return {
    capture: camera.capture ? `${camera.capture.width}×${camera.capture.height} at ${camera.capture.configuredFps} fps` : null,
    detection: camera.detectionInput ? `${camera.detectionInput.width}×${camera.detectionInput.height} (${camera.detectionInput.mode})` : null,
    delegates: camera.handDelegate || camera.poseDelegate ? `hand ${camera.handDelegate ?? '?'}, pose ${camera.poseDelegate ?? '?'}` : null,
    thread: camera.inferenceThread ?? null,
    landmarkMode: camera.landmarkMode ?? null,
    battery: batteryText(camera.battery, camera.gpuRenderer),
    gpu: camera.gpuRenderer === BRAVE ? 'hidden by Brave' : camera.gpuRenderer ?? null,
    handCapacity: camera.handCapacityFrames ?? null,
    ...(camera.trackerDelegates && { trackerDelegates: camera.trackerDelegates }),
    ...(camera.trackerDiagnostics && { trackerDiagnostics: camera.trackerDiagnostics }),
    frames: frames.length,
    durationS: +(durationMs / 1000).toFixed(1),
    sessionBlocks: sessionBlocks(frames),
    browserFps: camera.browserPresentedFps ?? null,
    processedFps: camera.processedFps ?? (durationMs > 0 ? +((frames.length - 1) / (durationMs / 1000)).toFixed(2) : null),
    handMs: average.handMs ?? null,
    posePerRunMs: average.poseMs !== undefined && camera.poseStride ? +(average.poseMs * camera.poseStride).toFixed(1) : null,
    totalMs: average.totalMs ?? null,
    slowestProcessingMs: camera.maxProcessingMs ?? null,
    fpsByHands: [0, 1, 2].map(n => fpsWhere(frames, frame => hands(frame) === n)),
    framesByHands: [0, 1, 2].map(n => frames.filter(frame => hands(frame) === n).length),
    fpsSigning: spans.length ? fpsWhere(frames, signing) : null,
    fpsRest: spans.length ? fpsWhere(frames, frame => !signing(frame)) : null,
    longestGaps: gaps,
    // C5: time from sending a window to the sign model to its answer (rows[].roundTripMs; Live and Lab exports).
    requestMs: medianAndP90((data.rows ?? []).map(row => row?.roundTripMs).filter(ms => ms !== null && ms !== undefined)),
  }
}

function table(runs) {
  const show = v => v === null || v === undefined ? '–' : typeof v === 'object' ? JSON.stringify(v) : String(v)
  const rows = [
    ['Camera', r => r.capture],
    ['Detection input', r => r.detection],
    ['Delegates / thread', r => [r.delegates, r.thread].filter(Boolean).join(', ') || null],
    ['Battery', r => r.battery],
    ['GPU (browser)', r => r.gpu],
    ['Frames / seconds', r => `${r.frames} / ${r.durationS}`],
    ['Browser fps', r => r.browserFps],
    ['Processed fps', r => r.processedFps],
    ['Hand model ms/frame', r => r.handMs],
    ['Frames 1-hand / 2-hand model', r => r.handCapacity ? `${r.handCapacity.oneHand} / ${r.handCapacity.twoHands}` : null],
    ['Hand ms 1-hand / 2-hand', r => r.handCapacity ? `${r.handCapacity.oneHandMs ?? '–'} / ${r.handCapacity.twoHandsMs ?? '–'}` : null],
    ['Pose ms per run', r => r.posePerRunMs],
    ['Slowest frame ms', r => r.slowestProcessingMs],
    ['fps 0 / 1 / 2 hands', r => r.fpsByHands.map(show).join(' / ')],
    ['frames 0 / 1 / 2 hands', r => r.framesByHands.join(' / ')],
    ['fps signing / rest', r => `${show(r.fpsSigning)} / ${show(r.fpsRest)}`],
    ['Sign model request ms (median / slowest 10%)', r => r.requestMs ? `${r.requestMs.median} / ${r.requestMs.p90} (n=${r.requestMs.count})` : null],
    ['Longest frame gaps ms', r => r.longestGaps.slice(0, 3).map(g => `${Math.round(g.gapMs)}@${(g.atMs / 1000).toFixed(1)}s`).join(' ')],
  ]
  if (runs.some(r => r.trackerDiagnostics)) {
    rows.push(
      ['One-hand delegate', r => r.trackerDelegates?.oneHand?.delegate],
      ['One-hand runtime failures', r => r.trackerDiagnostics?.oneHandRuntimeFailures],
      ['Copy ms / busy / replaced', r => {
        const copy = r.trackerDiagnostics?.frameCopy
        return copy ? `${show(copy.averageMs)} / ${copy.copyBusyFrames} / ${copy.replacedBitmaps}` : null
      }],
    )
  }
  const blockCount = Math.max(...runs.map(run => run.sessionBlocks.length))
  for (let index = 0; index < blockCount; index++) {
    rows.push([`FPS from min ${index * 10}`, run => run.sessionBlocks[index]?.fps])
  }
  if (blockCount) {
    rows.push(['Final / initial FPS', run => {
      const blocks = run.sessionBlocks
      if (!blocks[0]?.intervals) return null
      const rate = block => block.intervals / block.durationS
      return (100 * rate(blocks.at(-1)) / rate(blocks[0])).toFixed(2) + '%'
    }])
  }
  const columns = runs.map(r => r.name)
  const width = Math.max(...rows.map(([label]) => label.length)) + 2
  const colWidth = Math.max(24, ...runs.flatMap(r => rows.map(([, get]) => show(get(r)).length))) + 2
  const lines = [''.padEnd(width) + columns.map(c => c.padEnd(colWidth)).join('')]
  for (const [label, get] of rows) lines.push(label.padEnd(width) + runs.map(r => show(get(r)).padEnd(colWidth)).join(''))
  return lines.join('\n')
}

function main() {
  const argv = process.argv.slice(2)
  const jsonAt = argv.indexOf('--json')
  const json = jsonAt >= 0 ? argv[jsonAt + 1] : null
  const inputs = argv.filter((_, i) => jsonAt < 0 || (i !== jsonAt && i !== jsonAt + 1))
  const files = exportFiles(inputs)
  if (!files.length) { console.error('Usage: node scripts/reportCameraPerformance.cjs <export.json | folder> [...] [--json report.json]'); process.exit(1) }
  const runs = files.map(file => {
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''))
    const name = path.basename(file).replace(/^signsync-camera-diagnostics-|\.json$/g, '').replace(/^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d).*/, '$1 $2:$3')
    return { name, file: path.basename(file), ...measure(data) }
  })
  console.log(table(runs))
  if (json) fs.writeFileSync(json, JSON.stringify(runs, null, 1))
}

module.exports = { measure, fpsWhere, medianAndP90 }
if (require.main === module) main()
