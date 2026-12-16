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
  assert.deepEqual({ ...getLiveCameraSettings() }, { handDelegate: 'GPU', landmarkMode: 'both', mirror: false })
  assert.deepEqual({ ...updateLiveCameraSettings({ handDelegate: 'CPU', landmarkMode: 'hands', mirror: false }) }, { handDelegate: 'CPU', landmarkMode: 'hands', mirror: false })
  assert.deepEqual({ ...updateLiveCameraSettings({ handDelegate: 'TPU' }) }, { handDelegate: 'GPU', landmarkMode: 'hands', mirror: false })
  delete global.localStorage
})

test('mirror camera is a saved display setting, off by default', () => {
  const { updateLiveCameraSettings } = load(path.resolve('src/services/liveCameraSettings.ts'))
  assert.equal(updateLiveCameraSettings({ mirror: true }).mirror, true)
  assert.equal(updateLiveCameraSettings({ mirror: 'yes' }).mirror, false)
})
