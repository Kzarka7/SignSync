// Plan F1 (owner, 2026-12-20): Begin conversation is blocked when the camera or the server is missing,
// and the reason names which one.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')

const { beginBlockOf } = load(path.resolve('src/components/session-setup/beginBlock.ts'))
const ok = { camera: 'ready', microphone: 'ready', server: 'online', nameMissing: false }

test('everything ready: Begin is allowed', () => {
  assert.equal(beginBlockOf(ok), null)
})

test('a broken camera or microphone blocks Begin', () => {
  assert.equal(beginBlockOf({ ...ok, camera: 'error' }), 'devices')
  assert.equal(beginBlockOf({ ...ok, microphone: 'error' }), 'devices')
})

test('an offline server blocks Begin', () => {
  assert.equal(beginBlockOf({ ...ok, server: 'offline' }), 'server')
})

test('a broken part wins over a check still running', () => {
  assert.equal(beginBlockOf({ ...ok, camera: 'error', server: 'checking' }), 'devices')
  assert.equal(beginBlockOf({ ...ok, camera: 'checking', server: 'offline' }), 'server')
  assert.equal(beginBlockOf({ ...ok, camera: 'error', server: 'offline' }), 'devices')
})

test('Begin waits while the camera, microphone or server is still being checked', () => {
  assert.equal(beginBlockOf({ ...ok, camera: 'checking' }), 'checking')
  assert.equal(beginBlockOf({ ...ok, server: 'checking' }), 'checking')
})

test('a limited camera (warning) does not block, a missing name does', () => {
  assert.equal(beginBlockOf({ ...ok, camera: 'warning' }), null)
  assert.equal(beginBlockOf({ ...ok, nameMissing: true }), 'name')
})
