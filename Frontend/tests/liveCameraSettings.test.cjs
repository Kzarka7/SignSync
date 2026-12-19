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
  assert.deepEqual({ ...getLiveCameraSettings() }, { handDelegate: 'GPU', landmarkMode: 'both', mirror: false, maxDistance: 'normal', leftHanded: false })
  assert.deepEqual({ ...updateLiveCameraSettings({ handDelegate: 'CPU', landmarkMode: 'hands', mirror: false }) }, { handDelegate: 'CPU', landmarkMode: 'hands', mirror: false, maxDistance: 'normal', leftHanded: false })
  assert.deepEqual({ ...updateLiveCameraSettings({ handDelegate: 'TPU' }) }, { handDelegate: 'GPU', landmarkMode: 'hands', mirror: false, maxDistance: 'normal', leftHanded: false })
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

// Plan B6: left-handed signers.
test('left-handed signer is a saved setting, off by default', () => {
  const { updateLiveCameraSettings } = load(path.resolve('src/services/liveCameraSettings.ts'))
  assert.equal(updateLiveCameraSettings({ leftHanded: true }).leftHanded, true)
  assert.equal(updateLiveCameraSettings({ leftHanded: 1 }).leftHanded, false)
})

test('a mirrored sample reads left-handed signing as right-handed', () => {
  const { mirrorSample } = load(path.resolve('src/services/landmarks/mirrorSample.ts'))
  const p = (x, y = 0.5) => ({ x, y, z: 0.1, visibility: 0.9 })
  const pose = { nose: p(0.5), leftShoulder: p(0.7), rightShoulder: p(0.3), leftElbow: p(0.8), rightElbow: p(0.2),
    leftWrist: p(0.75, 0.3), rightWrist: p(0.25, 0.8), leftHip: p(0.65), rightHip: p(0.35) }
  const sample = { timestamp: 5, leftHand: [p(0.75, 0.3)], rightHand: null, pose }
  const mirrored = mirrorSample(sample)
  assert.equal(mirrored.timestamp, 5)
  assert.equal(mirrored.leftHand, null)
  assert.equal(mirrored.rightHand[0].x, 0.25, 'the signing left hand becomes the right hand, on the other side')
  assert.equal(mirrored.rightHand[0].y, 0.3)
  assert.equal(mirrored.rightHand[0].z, 0.1)
  assert.equal(mirrored.pose.rightWrist.x, 0.25)
  assert.equal(mirrored.pose.rightWrist.y, 0.3, 'the raised wrist is now the right one')
  assert.equal(mirrored.pose.leftShoulder.x, 0.7)
  assert.equal(mirrored.pose.nose.x, 0.5)
  assert.equal(sample.leftHand[0].x, 0.75, 'the original sample is not changed')
  const back = mirrorSample(mirrored).pose
  for (const name of Object.keys(pose)) assert.ok(Math.abs(back[name].x - pose[name].x) < 1e-9 && back[name].y === pose[name].y, 'mirroring twice gives the original: ' + name)
})
