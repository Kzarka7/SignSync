// Plan C1 ("2026-12-17 Live Function Improvement Plan"): camera exports say whether the laptop was plugged in, which
// GPU the browser uses, and how many frames ran with the one-hand vs the two-hand model.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

const { loadBattery, batteryNow, gpuRenderer, resetDeviceInfo } = load('src/services/deviceInfo.ts')
const { createCameraProfile } = load('src/services/cameraProfile.ts')
const { measure } = require('../scripts/reportCameraPerformance.cjs')

test('battery readings stay live after loading and are null without the Battery API', async () => {
  resetDeviceInfo()
  const manager = { charging: false, level: 0.734 }
  assert.equal(batteryNow(), null)
  await loadBattery({ getBattery: async () => manager })
  assert.deepEqual({ ...batteryNow() }, { charging: false, level: 0.73 })
  manager.charging = true
  assert.equal(batteryNow().charging, true)

  resetDeviceInfo()
  assert.equal(await loadBattery({}), null)
  assert.equal(batteryNow(), null)
  resetDeviceInfo()
  await loadBattery({ getBattery: async () => { throw Error('not allowed') } })
  assert.equal(batteryNow(), null)

  // Brave answers "charging, 100%" on battery too, so its reading is not recorded.
  resetDeviceInfo()
  await loadBattery({ brave: {}, getBattery: async () => ({ charging: true, level: 1 }) })
  assert.equal(batteryNow(), null)
})

test('the GPU name is the unmasked WebGL renderer, read once, and null without WebGL', () => {
  resetDeviceInfo()
  let created = 0, lost = false
  const gl = { RENDERER: 1, getExtension: name => name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 2 }
    : name === 'WEBGL_lose_context' ? { loseContext: () => { lost = true } } : null,
  getParameter: id => id === 2 ? 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1050 Ti Direct3D11)' : 'WebKit WebGL' }
  const create = () => { created++; return gl }
  assert.equal(gpuRenderer(create), 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1050 Ti Direct3D11)')
  assert.equal(gpuRenderer(create), 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1050 Ti Direct3D11)')
  assert.equal(created, 1)
  assert.equal(lost, true, 'the probe context is released')

  resetDeviceInfo()
  assert.equal(gpuRenderer(() => ({ ...gl, getExtension: () => null })), 'WebKit WebGL', 'masked renderer when the extension is refused')
  resetDeviceInfo()
  assert.equal(gpuRenderer(() => null), null)
})

test('the camera profile counts frames by hand model capacity with their hand time', () => {
  const profile = createCameraProfile()
  const frame = (completedAt, handCapacity, handMs) => ({ completedAt, handCapacity, handMs, poseMs: 0, overlayMs: 0, resizeMs: 0, otherMs: 0, totalMs: handMs, hidden: false })
  profile.start()
  profile.add(frame(0, 1, 20)); profile.add(frame(50, 1, 22)); profile.add(frame(100, 2, 35))
  assert.deepEqual({ ...profile.snapshot().handCapacityFrames }, { oneHand: 2, twoHands: 1, oneHandMs: 21, twoHandsMs: 35 })
  profile.start()
  profile.add(frame(0, undefined, 30))
  assert.equal(profile.snapshot().handCapacityFrames, null, 'no capacity without the hand model')
})

test('the FPS report shows battery from start to end of the run, the GPU and the capacity split', () => {
  const m = measure({ featureOrder: [], frames: [], cameraPerformance: {
    battery: { atStart: { charging: true, level: 0.8 }, atEnd: { charging: false, level: 0.72 } },
    gpuRenderer: 'ANGLE (Intel, Intel(R) UHD Graphics)', handCapacityFrames: { oneHand: 300, twoHands: 40, oneHandMs: 21, twoHandsMs: 34 } } })
  assert.equal(m.battery, 'plugged in 80% → battery 72%')
  assert.equal(m.gpu, 'ANGLE (Intel, Intel(R) UHD Graphics)')
  assert.equal(m.handCapacity.oneHand, 300)
  assert.equal(measure({ cameraPerformance: { battery: { atStart: null, atEnd: null } } }).battery, 'not available')
  assert.equal(measure({ cameraPerformance: {} }).battery, null)
  const full = { charging: true, level: 1 }
  const brave = measure({ cameraPerformance: { battery: { atStart: full, atEnd: full }, gpuRenderer: 'Brave' } })
  assert.equal(brave.battery, 'hidden by Brave: note it by hand', 'an older Brave export never claims to be plugged in')
  assert.equal(brave.gpu, 'hidden by Brave')
})

test('the FPS report gives the sign model request time from the recognition rows (plan C5)', () => {
  const rows = [120, null, 80, 100, 400, 90].map(roundTripMs => ({ roundTripMs }))
  const m = measure({ cameraPerformance: {}, rows })
  assert.equal(m.requestMs.median, 100)
  assert.equal(m.requestMs.p90, 400)
  assert.equal(m.requestMs.count, 5)
  assert.equal(measure({ cameraPerformance: {} }).requestMs, null)
})
