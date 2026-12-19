const { test } = require('node:test')
const assert = require('node:assert/strict')
const { analyzeExport, summarize } = require('../scripts/reportHandLag.cjs')

// A synthetic export: 100 ms frames, a fresh pose every 4th frame, hips at y = 2.2 (raised line 0.99, lowered 1.32).
const ORDER = ['pose.leftWrist.x', 'pose.leftWrist.y', 'pose.rightWrist.x', 'pose.rightWrist.y', 'pose.leftHip.y', 'pose.rightHip.y',
  'leftHand.present', 'leftHand.wrist.x', 'leftHand.wrist.y', 'rightHand.present', 'rightHand.wrist.x', 'rightHand.wrist.y']
function build(length, { rightWristY, rightSlot = () => false, leftSlot = () => false, stride = 4 }) {
  const frames = []
  let poseY = rightWristY(0)
  for (let i = 0; i < length; i++) {
    if (i % stride === 0) poseY = rightWristY(i) + i * 1e-5 // each pose update differs, like real ones
    const right = rightSlot(i), left = leftSlot(i)
    frames.push({ timestamp: i * 100, valid: true, features: [
      .8, 2.0, -.8, poseY, 2.2, 2.2,
      left ? 1 : 0, left ? -.8 : 0, left ? .5 : 0,
      right ? 1 : 0, right ? -.8 : 0, right ? .5 : 0] })
  }
  return { featureOrder: ORDER, frames, cameraPerformance: { poseStride: stride } }
}

test('entry lag is the time from the pose seeing the raised wrist to the first hand landmarks, as a range', () => {
  // Pose fresh at frames 0,4,8,12...: lowered at 4, raised at 8 (seen at 800 ms, before = 400 ms). Hand from frame 10.
  const report = analyzeExport(build(40, { rightWristY: i => i < 8 ? 2.0 : .4, rightSlot: i => i >= 10 && i < 30 }))
  assert.equal(report.entries.length, 1)
  assert.deepEqual(report.entries[0], { side: 'right', at: 800, found: true, atLeast: 200, atMost: 600, wrongSide: false })
})

test('a hand found before the pose catches up gives a negative lag; one in the other slot is a wrong-side entry', () => {
  const early = analyzeExport(build(40, { rightWristY: i => i < 8 ? 2.0 : .4, rightSlot: i => i >= 6 && i < 30 }))
  assert.equal(early.entries[0].atLeast, -200)
  const wrong = analyzeExport(build(40, { rightWristY: i => i < 8 ? 2.0 : .4, leftSlot: i => i >= 9 && i < 30 }))
  assert.equal(wrong.entries[0].wrongSide, true)
  assert.equal(wrong.entries[0].atLeast, 100)
})

test('exit linger is how long the landmarks stay after the pose sees the wrist lowered; short dropouts do not split a run', () => {
  // Raised until frame 20, lowered from 24 (seen 2400, before 2000). Hand clears at frame 27; a one-frame dropout at 15 is merged.
  const report = analyzeExport(build(40, { rightWristY: i => i >= 8 && i < 24 ? .4 : 2.0, rightSlot: i => i >= 10 && i < 27 && i !== 15 }))
  assert.equal(report.entries.length, 1)
  assert.deepEqual(report.exits, [{ side: 'right', at: 2400, atLeast: 300, atMost: 700 }])
  const summary = summarize(report)
  assert.equal(summary.exitAtLeast.median, 300)
})

test('a hand found after the arm was lowered again belongs to the next raise, not to the brief one before it', () => {
  // Brief raise at 8 (lowered again at 12), real raise at 20; the hand appears at frame 21.
  const report = analyzeExport(build(40, { rightWristY: i => (i >= 8 && i < 12) || i >= 20 ? .4 : 2.0, rightSlot: i => i >= 21 && i < 35 }))
  assert.deepEqual(report.entries.map(e => [e.at, e.found, e.atLeast]), [[800, false, undefined], [2000, true, 100]])
})

test('a raise with no hand found counts as an entry without a lag; a wrist between the lines changes nothing', () => {
  const none = analyzeExport(build(40, { rightWristY: i => i < 8 ? 2.0 : .4 }))
  assert.deepEqual(none.entries, [{ side: 'right', at: 800, found: false }])
  const between = analyzeExport(build(40, { rightWristY: i => i < 8 ? 2.0 : 1.1, rightSlot: i => i >= 10 }))
  assert.equal(between.entries.length, 0)
})
