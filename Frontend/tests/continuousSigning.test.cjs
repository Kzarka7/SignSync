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
