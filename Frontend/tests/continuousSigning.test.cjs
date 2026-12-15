const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')

// Continuous signing ("2026-12-15 Continuous Signing and Sentence Plan", A3 + A4, owner Q1). Measured with
// scripts/replayCameraDiagnostics.cjs on the 12-15 IX-2 SAD WHY run and the 7 drill runs of 12-13.
const { createActivityPolicy } = load(path.resolve('src/services/landmarks/continuousRecognition.ts'))
const { jointV2SessionOptions, JOINT_V3_MODES, FOLLOW_ON_CONFIRMATION_MS } = load(path.resolve('src/services/landmarks/jointV2Gates.ts'))

const sign = (label, score = .99) => ({ requestId: 'r', label, score, accepted: true, top3: [{ label, score }] })

test('a sign that follows another needs its two readings 250 ms apart, whatever the acceptance setting', () => {
  // Acceptance 1 ms (the owner's setting): two readings 200 ms apart are enough for a first sign...
  const first = createActivityPolicy({ confirmationWindows: 2, confirmationHistory: 4, confirmationMs: 1 })
  first.update(sign('COMMUNICATION'), 2830)
  assert.equal(first.update(sign('COMMUNICATION'), 3030).emit, true)
  // ...but not for a follow-on sign: the window grew and the reading changed to the sign really made (SAD).
  const followOn = createActivityPolicy({ confirmationWindows: 2, confirmationHistory: 4, confirmationMs: 1 })
  followOn.update(sign('COMMUNICATION'), 2830, undefined, undefined, undefined, FOLLOW_ON_CONFIRMATION_MS)
  assert.equal(followOn.update(sign('COMMUNICATION'), 3030, undefined, undefined, undefined, FOLLOW_ON_CONFIRMATION_MS).reason, 'confirming')
  followOn.update(sign('SAD'), 3420, undefined, undefined, undefined, FOLLOW_ON_CONFIRMATION_MS)
  assert.equal(followOn.update(sign('SAD'), 3580, undefined, undefined, undefined, FOLLOW_ON_CONFIRMATION_MS).reason, 'confirming')
  assert.equal(followOn.update(sign('SAD'), 3760, undefined, undefined, undefined, FOLLOW_ON_CONFIRMATION_MS).emit, true)
})

test('a longer acceptance setting still wins over the follow-on minimum', () => {
  const policy = createActivityPolicy({ confirmationWindows: 2, confirmationHistory: 4, confirmationMs: 600 })
  policy.update(sign('GO'), 0, undefined, undefined, undefined, 250)
  assert.equal(policy.update(sign('GO'), 300, undefined, undefined, undefined, 250).reason, 'confirming')
  assert.equal(policy.update(sign('GO'), 600, undefined, undefined, undefined, 250).emit, true)
})

test('joint v3 All (Lab and Live) turns on the window restart and the follow-on span; other modes do not', () => {
  const all = jointV2SessionOptions(JOINT_V3_MODES.all)
  assert.equal(all.reanchorAfterNonSign, true)
  assert.equal(all.followOnConfirmationMs, 250)
  for (const mode of [JOINT_V3_MODES.signs, 'lab-joint-v2-all', 'lab-signs100-motion-e-v1']) {
    const options = jointV2SessionOptions(mode)
    assert.equal(options.reanchorAfterNonSign, undefined, mode)
    assert.equal(options.followOnConfirmationMs, undefined, mode)
  }
})

// A frame with the right hand (and optionally the left) in view; `shape` places the thumb, index and middle tips
// in hand sizes (wrist to middle knuckle = .1).
function handFrame(t, { both = false, indexMiddle = .4, thumbIndex = .8 } = {}) {
  const features = Array(164).fill(0)
  const put = (offset, j, x, y) => { features[offset + j * 3] = x; features[offset + j * 3 + 1] = y }
  for (const [flag, offset, x0] of [[100, 101, .6], ...(both ? [[36, 37, .4]] : [])]) {
    features[flag] = 1
    for (let j = 0; j < 21; j++) put(offset, j, x0, .5 - j * .005)
    put(offset, 0, x0, .5); put(offset, 9, x0, .4) // hand size .1
    put(offset, 8, x0, .3); put(offset, 12, x0 + indexMiddle * .1, .3); put(offset, 4, x0 + thumbIndex * .1, .3)
  }
  return { timestamp: t, valid: true, features }
}
const reading = label => ({ requestId: 'r', label, score: .99, accepted: true, top3: [{ label, score: .99 }] })

test('handshape checks: TEN with both hands up is HELP; TEN with one hand stays TEN', () => {
  const { applyHandshapeChecks } = load(path.resolve('src/services/landmarks/jointV2Gates.ts'))
  const twoHands = Array.from({ length: 12 }, (_, i) => handFrame(i * 50, { both: i < 8 }))
  const help = applyHandshapeChecks(twoHands, reading('TEN'))
  assert.equal(help.prediction.label, 'HELP')
  assert.equal(help.handshape.resolvedTo, 'HELP')
  const oneHand = Array.from({ length: 12 }, (_, i) => handFrame(i * 50, { both: i < 2 }))
  assert.equal(applyHandshapeChecks(oneHand, reading('TEN')).prediction.label, 'TEN')
})

test('handshape checks: V/TWO with the fingers together closing onto the thumb is NO; a spread V stays V', () => {
  const { applyHandshapeChecks } = load(path.resolve('src/services/landmarks/jointV2Gates.ts'))
  const no = Array.from({ length: 12 }, (_, i) => handFrame(i * 50, { indexMiddle: .15, thumbIndex: i === 6 ? .1 : .5 }))
  assert.equal(applyHandshapeChecks(no, reading('V')).prediction.label, 'NO')
  assert.equal(applyHandshapeChecks(no, reading('TWO')).prediction.label, 'NO')
  const v = Array.from({ length: 12 }, (_, i) => handFrame(i * 50, { indexMiddle: .42, thumbIndex: .7 }))
  assert.equal(applyHandshapeChecks(v, reading('V')).prediction.label, 'V')
  // Fingers together but the thumb never touches (U-like): not NO.
  const apart = Array.from({ length: 12 }, (_, i) => handFrame(i * 50, { indexMiddle: .15, thumbIndex: .6 }))
  assert.equal(applyHandshapeChecks(apart, reading('V')).prediction.label, 'V')
  // Other labels are untouched.
  assert.equal(applyHandshapeChecks(no, reading('GOOD')).handshape, null)
  assert.equal(jointV2SessionOptions(JOINT_V3_MODES.all).handshapeChecks, true)
})
