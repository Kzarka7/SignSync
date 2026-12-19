// Plan C6: warn when the camera's processed frame rate stays under about 15 fps for a few seconds.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')
const { nextSlowCameraState, SLOW_CAMERA_IDLE, SLOW_CAMERA_POLL_MS } = load(path.resolve('src/services/landmarks/slowCamera.ts'))

// Feeds one reading per poll, as the hook does; returns whether the warning showed at each poll.
function run(readings) {
  let state = SLOW_CAMERA_IDLE
  return readings.map((fps, i) => (state = nextSlowCameraState(state, fps, i * SLOW_CAMERA_POLL_MS)).slow)
}

test('a throttled run shows the warning after a few seconds', () => {
  const shown = run(Array(8).fill(10))
  assert.equal(shown.slice(0, 3).some(Boolean), false)
  assert.equal(shown.at(-1), true)
})

test('a normal run never shows it', () => {
  assert.equal(run(Array(20).fill(28)).some(Boolean), false)
})

test('a short dip does not show it', () => {
  assert.equal(run([28, 9, 9, 28, 9, 9, 28, 28]).some(Boolean), false)
})

test('once shown it stays through a rate near 15 and clears after a few good seconds', () => {
  const shown = run([...Array(5).fill(10), 16, 14, 16, 17, ...Array(6).fill(25)])
  assert.equal(shown[8], true)
  assert.equal(shown.at(-1), false)
})

test('no reading (camera off or tab hidden) resets it', () => {
  assert.equal(run([...Array(6).fill(10), null]).at(-1), false)
})
