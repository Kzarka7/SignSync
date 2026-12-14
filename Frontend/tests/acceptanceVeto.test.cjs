const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')

// Live sign acceptance plan, step 3 ("2026-12-15 Live Sign Acceptance Plan"): when the outer check vetoes a sign
// the segment's policy accepted (hand withdrawing), the policy must not stay latched on it. Before the fix the
// sign was lost: confirming -> withdrawal_reemit_suppressed -> duplicate_sign_suppressed ...
const { createActivityPolicy } = load(path.resolve('src/services/landmarks/continuousRecognition.ts'))
const { createDiagnosticSession } = load(path.resolve('src/services/landmarks/recognitionDiagnostics.ts'))
const { jointV2SessionOptions } = load(path.resolve('src/services/landmarks/jointV2Gates.ts'))

const sign = (label, score = .99) => ({ requestId: 'r', label, score, accepted: true, top3: [{ label, score }] })

test('a vetoed acceptance does not latch: the same sign needs fresh confirmation, then prints', () => {
  const policy = createActivityPolicy({ confirmationWindows: 2, confirmationHistory: 4, confirmationMs: 100 })
  policy.update(sign('NAME'), 0)
  const accepted = policy.update(sign('NAME'), 150)
  assert.equal(accepted.emit, true)
  policy.vetoAcceptance('withdrawal_reemit_suppressed')
  assert.equal(policy.state.waitingForBoundary, false)
  assert.equal(policy.state.lastAcceptedLabel, null)
  const next = policy.update(sign('NAME'), 300)
  assert.equal(next.reason, 'confirming', 'not duplicate_sign_suppressed; the old votes were used up')
  assert.equal(policy.update(sign('NAME'), 450).emit, true)
  assert.ok(policy.events.some(e => e.type === 'acceptance_vetoed' && e.reason === 'withdrawal_reemit_suppressed'))
})

test('a veto restores the previous accepted sign, so its duplicates stay suppressed', () => {
  const policy = createActivityPolicy({ confirmationWindows: 2, confirmationHistory: 4, confirmationMs: 100 })
  policy.update(sign('MY'), 0); assert.equal(policy.update(sign('MY'), 150).emit, true)
  policy.update(sign('NAME'), 300); assert.equal(policy.update(sign('NAME'), 450).emit, true)
  policy.vetoAcceptance('withdrawal_reemit_suppressed')
  assert.equal(policy.state.lastAcceptedLabel, 'MY')
  assert.equal(policy.update(sign('MY'), 600).reason, 'duplicate_sign_suppressed')
})

test('veto without a fresh acceptance changes nothing', () => {
  const policy = createActivityPolicy({ confirmationWindows: 2, confirmationHistory: 4, confirmationMs: 100 })
  policy.update(sign('MY'), 0); policy.update(sign('MY'), 150)
  policy.update(sign('MY'), 300) // duplicate, not an acceptance
  policy.vetoAcceptance('withdrawal_reemit_suppressed')
  assert.equal(policy.state.lastAcceptedLabel, 'MY')
  assert.equal(policy.state.waitingForBoundary, true)
  assert.ok(!policy.events.some(e => e.type === 'acceptance_vetoed'))
})

// Right hand (slot 100) with every joint at (x, y); shoulders visible.
function frame(t, x = 0, y = 0) {
  const features = Array(164).fill(0); features[7] = features[11] = 1; features[100] = 1
  for (let j = 0; j < 21; j++) { features[101 + j * 3] = x; features[102 + j * 3] = y + j * .01 }
  return { timestamp: t, valid: true, features }
}

test('session: a second sign that dips down and comes back up is printed, not lost as a duplicate', async () => {
  const modelMode = 'lab-joint-v2-signs'
  const session = createDiagnosticSession({ source: 'video', name: 'dip', modelMode, recognitionMode: 'segmented',
    segmentAcceptance: 'confirmation', ...jointV2SessionOptions(modelMode),
    settings: { strideMs: 150, confirmationWindows: 2, confirmationHistory: 4, confirmationMs: 150 },
    onChange() {}, now: () => 0, id: (() => { let n = 0; return () => `d${n++}` })(),
    predict: async ({ requestId, frames }) => {
      // Sideways travel in the window = the second sign (NAME); none = the first (MY).
      const xs = frames.map(f => f.features[101])
      const label = Math.max(...xs) - Math.min(...xs) >= .15 ? 'NAME' : 'MY'
      return { requestId, label, score: .99, accepted: true, top3: [{ label, score: .99 }], model: modelMode, inferenceMs: 1, frameCount: 40 }
    } })
  for (let t = 0; t <= 3500; t += 25) {
    const entry = .12 * Math.min(1, t / 150)
    // MY held until 1050 ms; then NAME moves sideways while the hand dips .3 down (to 1700 ms) and rises back.
    const side = .48 * Math.max(0, Math.min(1, (t - 1050) / 200))
    const dip = t < 1050 ? 0 : t < 1700 ? .3 * (t - 1050) / 650 : Math.max(0, .3 - .3 * (t - 1700) / 500)
    await session.observeFeatures(frame(t, entry + side, dip))
  }
  const report = JSON.parse(JSON.stringify(session.report()))
  assert.ok(report.rows.some(row => row.reason === 'withdrawal_reemit_suppressed'), 'the dip is vetoed while the hand is low')
  assert.deepEqual(report.transcript.map(e => e.label), ['MY', 'NAME'])
})

test('step 4: a drop is a withdrawal only while the hand still falls, settles at rest, or fades out', () => {
  const { checkWithdrawal, WITHDRAWAL_SETTINGS } = load(path.resolve('src/services/landmarks/jointV2Gates.ts'))
  const path_ = ys => ys.map((y, i) => frame(i * 30, 0, y))
  // Falls .6 and settles on the chest (POSS-1 after a wave): not a withdrawal.
  assert.equal(checkWithdrawal(path_([0, .2, .4, .6, .6, .6, .6, .6, .6, .6])).withdrawing, false)
  // Still falling at the end: withdrawal.
  assert.equal(checkWithdrawal(path_([0, .1, .2, .3, .4, .5, .6, .7, .8, .9])).withdrawing, true)
  // Settled below restY: at rest.
  const low = WITHDRAWAL_SETTINGS.restY + .1
  assert.equal(checkWithdrawal(path_([0, .5, low, low, low, low, low, low, low])).withdrawing, true)
  // The hand fades out at the end (too few tracked frames to measure): withdrawal.
  const fading = path_([0, .2, .4, .6, .6, .6, .6, .6, .6, .6]); fading.slice(-6).forEach(f => { f.features[100] = 0 })
  assert.equal(checkWithdrawal(fading).withdrawing, true)
  // Small drop: never a withdrawal.
  assert.equal(checkWithdrawal(path_([0, .05, .1, .12, .14])).withdrawing, false)
})
