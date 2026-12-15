// How often the hand detector lost the hand while signing, by hand height, for Recognition Lab or Live camera exports
// ("2026-12-15 Continuous Signing and Sentence Plan", A6: full-size hand detection vs the 640 px input).
//
//   node scripts/reportHandPresence.cjs <export.json | folder> [...]
//
// For every frame inside a gesture segment, the signing wrist's height comes from the pose (which keeps tracking the
// arm when the hand detector loses the hand) and is placed in a band relative to the nose and the shoulders:
// forehead/face, chin/chest, or low. A frame "misses the hand" when neither hand was detected.
// Local developer tooling: reads exports, changes nothing.
const fs = require('node:fs')
const path = require('node:path')

const files = process.argv.slice(2).flatMap(input => fs.statSync(input).isDirectory()
  ? fs.readdirSync(input).filter(f => /^signsync-camera-diagnostics-.*\.json$/.test(f)).sort().map(f => path.join(input, f)) : [input])
if (!files.length) { console.error('Usage: node scripts/reportHandPresence.cjs <export.json | folder> [...]'); process.exit(1) }

const BANDS = ['forehead/face', 'chin/chest', 'low']
for (const file of files) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''))
  const order = data.featureOrder
  const at = name => order.indexOf(name)
  const nose = at('pose.nose.y'), shoulders = [at('pose.leftShoulder.y'), at('pose.rightShoulder.y')]
  const wrists = [[at('pose.leftWrist.y'), at('pose.leftWrist.visibility')], [at('pose.rightWrist.y'), at('pose.rightWrist.visibility')]]
  const starts = data.segmentationEvents.filter(e => e.type === 'start')
  const spans = starts.map(s => [s.timestampMs, data.segmentationEvents.find(e => e.type !== 'start' && e.segmentId === s.segmentId)?.timestampMs])
    .filter(([, end]) => end !== undefined)
  const counts = Object.fromEntries(BANDS.map(band => [band, { frames: 0, missing: 0 }]))
  for (const frame of data.frames) {
    if (!frame.valid || !spans.some(([a, b]) => frame.timestamp >= a && frame.timestamp <= b)) continue
    const f = frame.features
    const ys = wrists.filter(([, v]) => f[v] > .3).map(([y]) => f[y])
    if (!ys.length) continue
    const shoulder = (f[shoulders[0]] + f[shoulders[1]]) / 2
    const height = (Math.min(...ys) - f[nose]) / Math.max(.02, shoulder - f[nose])
    const band = height < .5 ? BANDS[0] : height < 1.6 ? BANDS[1] : BANDS[2]
    counts[band].frames++
    if (f[36] !== 1 && f[100] !== 1) counts[band].missing++
  }
  const camera = data.cameraPerformance ?? {}
  const input = camera.detectionInput ? `${camera.detectionInput.width}x${camera.detectionInput.height} (${camera.detectionInput.mode})` : 'unknown'
  console.log(`\n${path.basename(file)}`)
  console.log(`  detection input ${input}, processed ${camera.processedFps ?? '?'} fps, ${data.frames.length} frames`)
  for (const band of BANDS) {
    const { frames, missing } = counts[band]
    console.log(`  ${band.padEnd(14)} hand missing in ${String(missing).padStart(4)} of ${String(frames).padStart(4)} signing frames`
      + (frames ? ` (${Math.round(100 * missing / frames)}%)` : ''))
  }
}
