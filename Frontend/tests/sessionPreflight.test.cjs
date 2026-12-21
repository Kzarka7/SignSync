// Plan F1: the sign model, speech to text and the voice are checked on Session setup; each warns with a fix.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')
const { modelCheck, speechCheck, voiceCheck, anyWarning } = load(path.resolve('src/services/sessionPreflight.ts'))
const state = check => check.state

test('the sign model: needs the server, then waits for ready, or says it did not load', () => {
  assert.equal(state(modelCheck('offline', null)), 'warning')
  assert.match(modelCheck('offline', null).advice, /needs the SignSync server/)
  assert.equal(state(modelCheck('online', null)), 'checking')
  assert.equal(state(modelCheck('checking', null)), 'checking')
  assert.equal(state(modelCheck('online', 'ready')), 'ready')
  assert.match(modelCheck('online', 'failed').advice, /did not load/)
})

test('speech to text: the chosen engine, and a browser that has speech recognition', () => {
  assert.equal(state(speechCheck(null, true)), 'checking')
  assert.equal(state(speechCheck({ kind: 'online' }, true)), 'ready')
  assert.equal(state(speechCheck({ kind: 'server' }, false)), 'ready', 'Whisper runs on the server')
  assert.match(speechCheck({ kind: 'online' }, false).advice, /no speech recognition/)
  const off = speechCheck({ kind: null, reason: 'The SignSync server is not running.' }, true)
  assert.equal(off.state, 'warning')
  assert.equal(off.detail, 'The SignSync server is not running.')
})

test('the voice: a voice for the conversation language, once the browser lists its voices', () => {
  assert.match(voiceCheck(false, true, true, 'English').advice, /cannot read messages aloud/)
  assert.equal(state(voiceCheck(true, false, false, 'Filipino')), 'checking')
  const none = voiceCheck(true, true, false, 'Filipino')
  assert.equal(none.state, 'warning')
  assert.equal(none.vars.language, 'Filipino')
  assert.equal(state(voiceCheck(true, true, true, 'Filipino')), 'ready')
})

test('a warning anywhere is reported; checking or ready is not', () => {
  assert.equal(anyWarning([{ state: 'ready' }, { state: 'checking' }]), false)
  assert.equal(anyWarning([{ state: 'ready' }, { state: 'warning' }]), true)
})
