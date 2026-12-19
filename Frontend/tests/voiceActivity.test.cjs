const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')

const { createVoiceDetector, levelDb, autoSendWait } = load(path.join(__dirname, '../src/services/speech/voiceActivity.ts'))

// Feed a level (dB) every 50 ms from `from` for `ms`; returns the last "talking" answer.
function feed(detector, db, from, ms) {
  let talking = false
  for (let t = from; t < from + ms; t += 50) talking = detector.update(db, t)
  return talking
}

test('levelDb is the RMS level in dBFS', () => {
  assert.equal(levelDb(new Float32Array(8)), -100)
  assert.ok(Math.abs(levelDb(new Float32Array(8).fill(.5)) - 20 * Math.log10(.5)) < 1e-9)
  assert.equal(levelDb([]), -100)
})

test('speech in a quiet room counts as voice, and stops counting 250 ms after it ends', () => {
  const detector = createVoiceDetector()
  assert.equal(feed(detector, -62, 0, 1000), false)
  assert.equal(feed(detector, -30, 1000, 500), true)
  assert.equal(detector.lastVoiceAt(), 1450)
  assert.equal(detector.update(-62, 1650), true)
  assert.equal(detector.update(-62, 1750), false)
})

test('steady fan noise is learned as the floor and never counts as voice; speech above it still does', () => {
  const detector = createVoiceDetector()
  feed(detector, -62, 0, 500)
  // A fan at -45 dB: 15 dB over the start floor, so voice at first, then the floor catches up.
  feed(detector, -45, 500, 8000)
  assert.ok(detector.floorDb() > -46, `floor ${detector.floorDb()}`)
  assert.equal(feed(detector, -45, 8500, 1000), false)
  assert.equal(feed(detector, -25, 9500, 300), true)
})

test('a long reply keeps counting as voice (the gaps between words hold the floor down)', () => {
  const detector = createVoiceDetector()
  feed(detector, -60, 0, 1000)
  // 20 s of talking with short word gaps.
  let t = 1000, last = true
  for (let i = 0; i < 40; i++) {
    last = feed(detector, -32, t, 400); t += 400
    feed(detector, -58, t, 100); t += 100
  }
  assert.equal(feed(detector, -32, t, 200), true)
  assert.ok(detector.floorDb() < -44)
})

test('a near-silent room is never voice, even far above a digital-silence floor', () => {
  const detector = createVoiceDetector()
  feed(detector, -100, 0, 500)
  assert.equal(feed(detector, -70, 500, 500), false)
})

test('auto-send waits for the later of the last words and the last voice', () => {
  // Words stopped at 1000, still talking at 2500: wait runs from 2500.
  assert.equal(autoSendWait({ now: 3000, lastTextAt: 1000, lastVoiceAt: 2500, delayMs: 2500 }), 2000)
  assert.equal(autoSendWait({ now: 5000, lastTextAt: 1000, lastVoiceAt: 2500, delayMs: 2500 }), 0)
  // New words after the voice stopped (an engine catching up) restart it from the words.
  assert.equal(autoSendWait({ now: 3000, lastTextAt: 2800, lastVoiceAt: 2000, delayMs: 1500 }), 1300)
  // No level reading: the words alone, as before E3.
  assert.equal(autoSendWait({ now: 3000, lastTextAt: 1000, lastVoiceAt: null, delayMs: 1500 }), 0)
})
