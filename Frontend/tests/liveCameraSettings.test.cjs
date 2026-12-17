const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')

// Live settings: hand model processor and landmark mode from the Recognition Lab (owner 2026-12-16).
test('live camera settings default to the Lab defaults, save, and reject unknown values', () => {
  const store = new Map()
  global.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  const { getLiveCameraSettings, updateLiveCameraSettings, DEFAULT_LIVE_CAMERA_SETTINGS } =
    load(path.resolve('src/services/liveCameraSettings.ts'))
  assert.deepEqual({ ...getLiveCameraSettings() }, { handDelegate: 'GPU', landmarkMode: 'both', mirror: false, maxDistance: 'normal' })
  assert.deepEqual({ ...updateLiveCameraSettings({ handDelegate: 'CPU', landmarkMode: 'hands', mirror: false }) }, { handDelegate: 'CPU', landmarkMode: 'hands', mirror: false, maxDistance: 'normal' })
  assert.deepEqual({ ...updateLiveCameraSettings({ handDelegate: 'TPU' }) }, { handDelegate: 'GPU', landmarkMode: 'hands', mirror: false, maxDistance: 'normal' })
  delete global.localStorage
})

test('mirror camera is a saved display setting, off by default', () => {
  const { updateLiveCameraSettings } = load(path.resolve('src/services/liveCameraSettings.ts'))
  assert.equal(updateLiveCameraSettings({ mirror: true }).mirror, true)
  assert.equal(updateLiveCameraSettings({ mirror: 'yes' }).mirror, false)
})

// Detection distance (owner 2026-12-17): people further than the limit are ignored.
test('detection distance is saved, defaults to 2 m, and rejects unknown values', () => {
  const { updateLiveCameraSettings, MAX_DISTANCE_SHOULDER_WIDTH } = load(path.resolve('src/services/liveCameraSettings.ts'))
  assert.equal(updateLiveCameraSettings({ maxDistance: 'far' }).maxDistance, 'far')
  assert.equal(updateLiveCameraSettings({ maxDistance: 'moon' }).maxDistance, 'normal')
  assert.ok(MAX_DISTANCE_SHOULDER_WIDTH.near > MAX_DISTANCE_SHOULDER_WIDTH.normal)
  assert.ok(MAX_DISTANCE_SHOULDER_WIDTH.normal > MAX_DISTANCE_SHOULDER_WIDTH.far)
  assert.equal(MAX_DISTANCE_SHOULDER_WIDTH.off, 0)
})

test('a person is too far when their shoulders are narrower than the limit', () => {
  const { isPersonTooFar } = load(path.resolve('src/services/landmarks/personDistance.ts'))
  const pose = (lx, rx, visibility = 1) => {
    const body = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility }))
    body[11] = { x: lx, y: .5, z: 0, visibility }; body[12] = { x: rx, y: .5, z: 0, visibility }
    return { landmarks: [body] }
  }
  assert.equal(isPersonTooFar(pose(.4, .6), 16 / 9, .15), false) // 20% of the width: close
  assert.equal(isPersonTooFar(pose(.45, .55), 16 / 9, .15), true) // 10%: far
  assert.equal(isPersonTooFar(pose(.45, .55), 16 / 9, 0), false) // no limit
  assert.equal(isPersonTooFar(pose(.45, .55, .2), 16 / 9, .15), false) // shoulders not visible: keep
  assert.equal(isPersonTooFar(null, 16 / 9, .15), false)
})
