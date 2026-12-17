const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')

const { followHandsForOverlay } = load(path.resolve('src/services/landmarks/poseOverlayFollow.ts'))
const point = (x, y) => ({ x, y, z: 0, visibility: 1 })
function pose() {
  const points = Array.from({ length: 25 }, () => point(0.5, 0.5))
  points[13] = point(0.4, 0.6) // left elbow
  points[15] = point(0.4, 0.7) // left wrist
  points[14] = point(0.6, 0.6) // right elbow
  points[16] = point(0.6, 0.7) // right wrist
  return points
}
const hand = (x, y) => [point(x, y), ...Array.from({ length: 20 }, () => point(x, y - 0.05))]

// Owner 2026-12-17: the drawn pose stepped every 4th frame while the hands moved smoothly.
test('between pose detections the drawn wrist follows the hand and the elbow moves half as far', () => {
  const original = pose()
  const drawn = followHandsForOverlay(original, { leftHand: hand(0.44, 0.62), rightHand: null }, 16 / 9)
  assert.deepEqual([drawn[15].x, drawn[15].y], [0.44, 0.62])
  assert.ok(Math.abs(drawn[13].x - 0.42) < 1e-9 && Math.abs(drawn[13].y - 0.56) < 1e-9)
  assert.deepEqual(drawn[16], original[16], 'the arm with no hand stays where pose put it')
  assert.deepEqual(original[15], point(0.4, 0.7), 'the detected pose (recognition input) is not changed')
})

test('a hand far from the pose wrist does not drag the arm', () => {
  const original = pose()
  assert.equal(followHandsForOverlay(original, { leftHand: hand(0.9, 0.2), rightHand: null }, 16 / 9), original)
})

test('no pose or no hands draws the detected pose unchanged', () => {
  assert.equal(followHandsForOverlay(undefined, { leftHand: hand(0.4, 0.7), rightHand: null }, 1), undefined)
  const original = pose()
  assert.equal(followHandsForOverlay(original, { leftHand: null, rightHand: null }, 1), original)
})
