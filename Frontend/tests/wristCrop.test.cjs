const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')

const { createWristCropPlanner, mapCropLandmarks, acceptCropHand, WRIST_CROP_SETTINGS } =
  load(path.join(__dirname, '../src/services/landmarks/wristCrop.ts'))

// 1280x720 frame, aspect 16/9. Shoulders 0.2 of the width apart -> width 0.356 aspect-corrected units.
const W = 1280, H = 720, ASPECT = W / H
function pose({ leftWrist = { x: .62, y: .45 }, rightWrist = { x: .38, y: .95 }, leftElbow = { x: .64, y: .62 } } = {}) {
  const points = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .1 }))
  points[11] = { x: .6, y: .4, z: 0, visibility: .99 }
  points[12] = { x: .4, y: .4, z: 0, visibility: .99 }
  points[13] = { ...leftElbow, z: 0, visibility: .9 }
  points[15] = { ...leftWrist, z: 0, visibility: .9 }
  points[16] = { ...rightWrist, z: 0, visibility: .9 }
  return points
}

test('a raised arm with no hand gets a crop after two missed frames, then every other frame', () => {
  const planner = createWristCropPlanner()
  const runs = Array.from({ length: 6 }, () => planner.plan(pose(), [], ASPECT, W, H))
  assert.deepEqual(runs.map(run => run ? run.side : null), [null, 0, null, 0, null, 0])
  const { rect } = runs[1]
  // 1.6 shoulder widths square, inside the frame, shifted from the wrist away from the elbow (upward here).
  assert.ok(Math.abs(rect.width - 1.6 * .2 * ASPECT * H) < 1e-6)
  assert.equal(rect.width, rect.height)
  assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= W && rect.y + rect.height <= H)
  assert.ok(rect.y + rect.height / 2 < .45 * H)
})

test('no crop when a hand is already near the wrist, or the arm is lowered, or the shoulders are missing', () => {
  const planner = createWristCropPlanner()
  for (let i = 0; i < 4; i++) assert.equal(planner.plan(pose(), [{ x: .63, y: .44 }], ASPECT, W, H), null)
  for (let i = 0; i < 4; i++) assert.equal(planner.plan(pose({ leftWrist: { x: .62, y: .9 } }), [], ASPECT, W, H), null)
  const noShoulders = pose(); noShoulders[11] = { ...noShoulders[11], visibility: .1 }
  for (let i = 0; i < 4; i++) assert.equal(planner.plan(noShoulders, [], ASPECT, W, H), null)
  assert.equal(planner.plan(null, [], ASPECT, W, H), null)
})

test('a hand far from the wrist does not count as that arm\'s hand', () => {
  const planner = createWristCropPlanner()
  planner.plan(pose(), [{ x: .2, y: .5 }], ASPECT, W, H)
  assert.equal(planner.plan(pose(), [{ x: .2, y: .5 }], ASPECT, W, H)?.side, 0)
})

test('two raised arms without hands take turns', () => {
  const planner = createWristCropPlanner({ ...WRIST_CROP_SETTINGS, everyFrames: 1 })
  const both = pose({ rightWrist: { x: .38, y: .45 } })
  const sides = Array.from({ length: 5 }, () => planner.plan(both, [], ASPECT, W, H)?.side ?? null)
  assert.deepEqual(sides, [null, 0, 1, 0, 1])
})

test('crop landmarks map back to full-frame coordinates and are kept only near the wrist', () => {
  const rect = { x: 640, y: 180, width: 360, height: 360 }
  const crop = Array.from({ length: 21 }, (_, i) => ({ x: .5, y: .5 + i * .01, z: -.1 }))
  const mapped = mapCropLandmarks(crop, rect, W, H)
  assert.ok(Math.abs(mapped[0].x - (640 + 180) / W) < 1e-9)
  assert.ok(Math.abs(mapped[0].y - (180 + 180) / H) < 1e-9)
  assert.ok(Math.abs(mapped[0].z - (-.1 * 360 / W)) < 1e-9)
  const plan = { side: 0, rect, wrist: { x: mapped[0].x, y: mapped[0].y + .05 }, shoulderWidth: .356 }
  assert.equal(acceptCropHand(mapped, plan, ASPECT), true)
  assert.equal(acceptCropHand(mapped, { ...plan, wrist: { x: .1, y: .9 } }, ASPECT), false)
  assert.equal(acceptCropHand(mapped.slice(0, 20), plan, ASPECT), false)
})
