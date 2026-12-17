const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')
const { applyLetterHoldGate, isWithdrawing, withdrawalDrop, jointV2SessionOptions, LETTER_HOLD_SETTINGS, WITHDRAWAL_SETTINGS } =
  load(path.resolve('src/services/landmarks/jointV2Gates.ts'))
const { SIGN_MOTION_SETTINGS } = load(path.resolve('src/services/landmarks/signMotionEvidence.ts'))
const { createDiagnosticSession } = load(path.resolve('src/services/landmarks/recognitionDiagnostics.ts'))

// Right hand (slot 100) with every joint at (x, y); shoulders visible.
function frame(t, x = 0, y = 0) {
  const features = Array(164).fill(0); features[7] = features[11] = 1; features[100] = 1
  for (let j = 0; j < 21; j++) { features[101 + j * 3] = x; features[102 + j * 3] = y + j * .01 }
  return { timestamp: t, valid: true, features }
}
const window = position => Array.from({ length: 30 }, (_, i) => frame(i * 30, ...position(i * 30)))
const held = window(() => [0, 0])
// Moves left through the end of the window (LEFT: the L handshape travelling sideways).
const moving = window(t => [-t / 600, 0])
const prediction = (label, score, familyBest) => ({ requestId: 'r', label, score, accepted: score >= .69,
  top3: [{ label, score }], model: 'lab-joint-v2-all-seed42-graph-diagnostics', inferenceMs: 1, frameCount: 40, familyBest })
const best = (sign, signScore, letter, letterScore) => ({
  sign: { label: sign, score: signScore, accepted: signScore >= .69 },
  letter: { label: letter, score: letterScore, accepted: letterScore >= .69 } })

test('letter hold gate: its own tuned hold (200 ms, travel .12), looser than a number hold', () => {
  assert.equal(LETTER_HOLD_SETTINGS.steadyMs, 200)
  assert.equal(LETTER_HOLD_SETTINGS.steadyTravel, .12)
  assert.ok(LETTER_HOLD_SETTINGS.steadyTravel > SIGN_MOTION_SETTINGS.steadyTravel)
  assert.deepEqual([...LETTER_HOLD_SETTINGS.exempt], ['J', 'Z'])
})

test('a held L is accepted as L', () => {
  const { prediction: out, letterHold } = applyLetterHoldGate(held, prediction('L', .99, best('LEFT', .01, 'L', .99)))
  assert.equal(out.label, 'L')
  assert.equal(out.accepted, true)
  assert.equal(letterHold.decision, 'letter_hold_ready')
  assert.equal(letterHold.steady, true)
})

test('a moving window whose top label is L gives the best sign (LEFT) with its own score', () => {
  const { prediction: out, letterHold } = applyLetterHoldGate(moving, prediction('L', .2, best('LEFT', .75, 'L', .2)))
  assert.equal(out.label, 'LEFT')
  assert.equal(out.score, .75)
  assert.equal(out.accepted, true)
  assert.equal(letterHold.decision, 'letter_moving_use_sign')
  assert.equal(letterHold.modelLabel, 'L')
  assert.ok(letterHold.displacement > LETTER_HOLD_SETTINGS.steadyTravel)
  // Not renormalised: a sign the model barely supports is not accepted.
  const weak = applyLetterHoldGate(moving, prediction('L', .99, best('LEFT', .01, 'L', .99))).prediction
  assert.equal(weak.label, 'LEFT')
  assert.equal(weak.accepted, false)
})

test('J and Z are exempt from the hold', () => {
  for (const letter of ['J', 'Z']) {
    const { prediction: out, letterHold } = applyLetterHoldGate(moving, prediction(letter, .95, best('WHAT', .02, letter, .95)))
    assert.equal(out.label, letter)
    assert.equal(out.accepted, true)
    assert.equal(letterHold.decision, 'letter_motion_exempt')
  }
})

test('a letter whose end hold cannot be measured waits', () => {
  const short = held.slice(0, 3)
  assert.equal(applyLetterHoldGate(short, prediction('M', .98, best('MONDAY', .01, 'M', .98))).letterHold.decision,
    'awaiting_steady_letter')
})

test('held still, a moving sign on top gives way to a supported letter; numbers keep their own rule', () => {
  const up = applyLetterHoldGate(held, prediction('UP', .7, best('UP', .7, 'R', .25)))
  assert.equal(up.prediction.label, 'R')
  assert.equal(up.prediction.accepted, false)
  assert.equal(up.letterHold.decision, 'held_letter_over_sign')
  // Letter below pairMinScore, a moving hand, or a number: unchanged.
  assert.equal(applyLetterHoldGate(held, prediction('UP', .99, best('UP', .99, 'U', .009))).letterHold, null)
  assert.equal(applyLetterHoldGate(moving, prediction('UP', .7, best('UP', .7, 'R', .25))).letterHold, null)
  assert.equal(applyLetterHoldGate(held, prediction('FOUR', .6, best('FOUR', .6, 'B', .35))).prediction.label, 'FOUR')
  // Without familyBest (Signs / Fingerspelling modes, other models) nothing changes.
  assert.equal(applyLetterHoldGate(moving, prediction('L', .99)).letterHold, null)
})

test('withdrawal: the wrist ending .15 below its highest point', () => {
  assert.equal(WITHDRAWAL_SETTINGS.drop, .15)
  const dropping = window(t => [0, t / 1000 * .3])
  assert.ok(withdrawalDrop(dropping) >= .15)
  assert.equal(isWithdrawing(dropping), true)
  assert.equal(isWithdrawing(held), false)
  // Rising (raising the hand into a sign) is not a withdrawal.
  assert.equal(isWithdrawing(window(t => [0, -t / 1000 * .3])), false)
  assert.equal(withdrawalDrop([frame(0)]), null)
})

test('joint v2 modes get the 100-sign motion checks; only All gets the letter gate', () => {
  const options = mode => JSON.parse(JSON.stringify(jointV2SessionOptions(mode)))
  assert.deepEqual(options('lab-joint-v2-signs'),
    { staticMotionCheck: true, motionProfile: 'motion-e', noReemitWhileWithdrawing: true, poss1Check: true, poss3Check: true })
  assert.deepEqual(options('lab-joint-v2-all'),
    { staticMotionCheck: true, motionProfile: 'motion-e', noReemitWhileWithdrawing: true, poss1Check: true, poss3Check: true, letterHoldGate: true })
  assert.deepEqual(options('lab-joint-v2-letters'), { motionProfile: 'motion-e' })
  assert.deepEqual(options('lab-signs100-motion-e-v1'), {})
})

test('joint v3 modes get the joint v2 options without the withdrawal rule or the POSS-3 check', () => {
  const options = mode => JSON.parse(JSON.stringify(jointV2SessionOptions(mode)))
  const withoutWithdrawal = ({ noReemitWhileWithdrawing, ...rest }) => ({ ...rest, poss3Check: false })
  assert.deepEqual(options('lab-joint-v3-signs'), withoutWithdrawal(options('lab-joint-v2-signs')))
  assert.deepEqual(options('lab-joint-v3-letters'), options('lab-joint-v2-letters'))
  // v3 All adds the raised-hand restart (gestureSegmentation.ts RAISED_HAND_RESTART) and the continuous-signing
  // window restart + follow-on span (continuousSigning.test.cjs); v2 All does not.
  // Owner 2026-12-15: no withdrawal veto on joint v3 (Live's model).
  assert.deepEqual(options('lab-joint-v3-all'), { ...withoutWithdrawal(options('lab-joint-v2-all')), raisedHandRestart: true,
    reanchorAfterNonSign: true, followOnConfirmationMs: 250, handshapeChecks: true })
  assert.equal(options('lab-joint-v3-all').noReemitWhileWithdrawing, undefined)
})

// Open hand (FIVE / WAVE_GREETING) as in motionProfileE.test.cjs; `sway` tilts the fingertips sideways.
function openHand(t, sway = 0) {
  const f = frame(t)
  const joint = (i, x, y) => { f.features[101 + i * 3] = x; f.features[102 + i * 3] = y }
  for (let j = 0; j < 21; j++) joint(j, 0, 0)
  joint(9, 0, -.2)
  for (const [tip, x] of [[4, -.15], [8, -.08], [12, 0], [16, .08], [20, .15]]) joint(tip, x + sway, -.4)
  return f
}

async function runSession(modelMode, frames, predict) {
  const session = createDiagnosticSession({ source: 'video', name: 'joint', modelMode, recognitionMode: 'segmented',
    segmentAcceptance: 'confirmation', ...jointV2SessionOptions(modelMode), predict, onChange() {}, now: () => 0,
    id: (() => { let n = 0; return () => `r${n++}` })() })
  for (const f of frames) await session.observeFeatures(f)
  await session.finish()
  return JSON.parse(JSON.stringify(session.report()))
}

test('ported check: a waving open hand read as FIVE carries signMotion in joint Signs mode', async () => {
  // Rest, then a raised open hand waving for 2 s, then rest.
  const frames = []
  for (let t = 0; t <= 3000; t += 33) {
    if (t < 400 || t > 2600) { const f = frame(t, 0, 1); f.features[100] = 0; frames.push(f); continue }
    frames.push(openHand(t, .25 * Math.sin(t / 100)))
  }
  const report = await runSession('lab-joint-v2-signs', frames, async request => ({ requestId: request.requestId,
    label: 'FIVE', score: .95, accepted: true, top3: [{ label: 'FIVE', score: .95 }, { label: 'WAVE_GREETING', score: .04 }],
    model: 'lab-joint-v2-signs-seed42-graph-diagnostics', inferenceMs: 1, frameCount: 40 }))
  assert.equal(report.signMotionSettings.profile, 'motion-e')
  assert.equal(report.withdrawalSettings.drop, .15)
  assert.equal(report.letterHoldSettings, null)
  const checked = report.rows.filter(row => row.signMotion)
  assert.ok(checked.length > 0, 'FIVE rows are checked for motion')
  assert.ok(checked.every(row => row.signMotion.cue === 'lateral_palm_turn'))
  assert.ok(!report.transcript.some(entry => entry.label === 'FIVE'), 'a waving hand is never emitted as FIVE')
})

test('All mode session records the letter gate on its rows', async () => {
  const frames = []
  for (let t = 0; t <= 3000; t += 33) {
    if (t < 400 || t > 2600) { const f = frame(t, 0, 1); f.features[100] = 0; frames.push(f); continue }
    frames.push(frame(t, t < 900 ? (t - 400) / 1000 : .5, 0))
  }
  const report = await runSession('lab-joint-v2-all', frames, async request => ({ requestId: request.requestId,
    label: 'L', score: .99, accepted: true, top3: [{ label: 'L', score: .99 }], familyBest: best('LEFT', .01, 'L', .99),
    model: 'lab-joint-v2-all-seed42-graph-diagnostics', inferenceMs: 1, frameCount: 40 }))
  assert.deepEqual(report.letterHoldSettings, JSON.parse(JSON.stringify(LETTER_HOLD_SETTINGS)))
  const gated = report.rows.filter(row => row.letterHold)
  assert.ok(gated.length > 0)
  assert.ok(gated.every(row => ['letter_hold_ready', 'letter_moving_use_sign', 'awaiting_steady_letter'].includes(row.letterHold.decision)))
  // Whatever was emitted as L was emitted on a steady hold.
  for (const entry of report.transcript.filter(e => e.label === 'L'))
    assert.equal(report.rows.find(row => row.requestId === entry.requestId).letterHold.decision, 'letter_hold_ready')
})

test('no second sign from the same segment while the hand withdraws (joint modes only)', async () => {
  const run = async (modelMode, direction) => {
    const session = createDiagnosticSession({ source: 'video', name: direction, modelMode, recognitionMode: 'segmented',
      segmentAcceptance: 'confirmation', ...jointV2SessionOptions(modelMode),
      settings: { strideMs: 150, confirmationWindows: 3, confirmationHistory: 4, confirmationMs: 400 },
      onChange() {}, now: () => 0, id: (() => { let n = 0; return () => `${direction}${n++}` })(),
      predict: async ({ requestId, frames }) => {
        const first = frames[0], last = frames.at(-1)
        const moved = Math.hypot(last.features[101] - first.features[101], last.features[102] - first.features[102]) >= .15
        const label = moved ? 'IX-3pl' : 'IX-3'
        return { requestId, label, score: .95, accepted: true, top3: [{ label, score: .95 }], model: modelMode,
          inferenceMs: 1, frameCount: 40 }
      } })
    for (let t = 0; t <= 2375; t += 25) {
      const progress = Math.max(0, Math.min(1, (t - 1050) / 200)), entry = .12 * Math.min(1, t / 150)
      // Sideways: the next sign. Down: the hand falling back to rest until it leaves the view.
      // Chest: the next sign placed lower (e.g. POSS-1 after WAVE_GREETING): it drops, then settles.
      let f
      if (direction === 'sideways') f = frame(t, entry + .48 * progress, 0)
      else if (direction === 'chest') f = frame(t, entry, .48 * progress)
      else { f = frame(t, entry, Math.max(0, (t - 1050) / 900)); if (t > 1050 + 900 * 1.4) f.features[100] = 0 }
      await session.observeFeatures(f)
    }
    return JSON.parse(JSON.stringify(session.report()))
  }
  const sideways = await run('lab-joint-v2-signs', 'sideways')
  assert.deepEqual(sideways.transcript.map(e => e.label), ['IX-3', 'IX-3pl'])
  const down = await run('lab-joint-v2-signs', 'down')
  assert.deepEqual(down.transcript.map(e => e.label), ['IX-3'])
  assert.ok(down.rows.some(row => row.reason === 'withdrawal_reemit_suppressed' && row.withdrawalDrop >= .15
    && row.withdrawalTail.tailDescent >= .03))
  // Owner's 2026-12-15 Live log: POSS-1 / IX-1 on the chest after a higher sign were vetoed on every window.
  const chest = await run('lab-joint-v2-signs', 'chest')
  assert.deepEqual(chest.transcript.map(e => e.label), ['IX-3', 'IX-3pl'], 'a sign placed lower is printed once settled')
  // Other models are unchanged: the 100-sign Lab mode still emits the second label on the same motion.
  const other = await run('lab-signs100-motion-e-v1', 'down')
  assert.deepEqual(other.transcript.map(e => e.label), ['IX-3', 'IX-3pl'])
  assert.equal(other.withdrawalSettings, null)
})

test('letter hold settings can be overridden per call (offline tuning replays)', () => {
  const p = prediction('L', .99, best('LEFT', .01, 'L', .99))
  assert.equal(applyLetterHoldGate(held, p).letterHold.decision, 'letter_hold_ready')
  const strict = applyLetterHoldGate(moving, p, { ...LETTER_HOLD_SETTINGS, steadyTravel: 10 }).letterHold
  assert.equal(strict.decision, 'letter_hold_ready')
  assert.equal(applyLetterHoldGate(moving, p).letterHold.decision, 'letter_moving_use_sign')
})

test('POSS-1 check: a still hand on the chest is POSS-1, a circling hand is PLEASE', () => {
  const { applyPoss1Check, POSS1_SETTINGS } = load(path.resolve('src/services/landmarks/jointV2Gates.ts'))
  const withShoulders = frames => frames.map(f => { const features = [...f.features]; features[4] = .6; features[8] = .4; return { ...f, features } })
  const still = withShoulders(window(t => [0, -t / 3000 > -.1 ? -t / 3000 : -.1]))  // rises, then rests
  const circling = withShoulders(window(t => [.03 * Math.cos(t / 60), .03 * Math.sin(t / 60)]))
  const please = { requestId: 'r', label: 'PLEASE', score: .99, accepted: true, top3: [] }
  const poss1 = { ...please, label: 'POSS-1' }
  const a = applyPoss1Check(still, please)
  assert.equal(a.prediction.label, 'POSS-1'); assert.equal(a.prediction.score, .99); assert.equal(a.poss1.resolvedTo, 'POSS-1')
  assert.ok(a.poss1.tailPath <= POSS1_SETTINGS.maxTailPath)
  const b = applyPoss1Check(circling, please)
  assert.equal(b.prediction.label, 'PLEASE'); assert.equal(b.poss1.resolvedTo, undefined)
  assert.equal(applyPoss1Check(circling, poss1).prediction.label, 'PLEASE')
  assert.equal(applyPoss1Check(still, { ...please, label: 'GOOD' }).poss1, null)
  assert.equal(applyPoss1Check(still, { ...please, rejectionReason: 'insufficient_hand_visibility' }).poss1, null)
})

test('POSS-1 check runs in the joint Signs and All modes, not Fingerspelling', () => {
  for (const v of ['v2', 'v3']) {
    assert.equal(jointV2SessionOptions(`lab-joint-${v}-signs`).poss1Check, true)
    assert.equal(jointV2SessionOptions(`lab-joint-${v}-all`).poss1Check, true)
    assert.equal(jointV2SessionOptions(`lab-joint-${v}-letters`).poss1Check, undefined)
  }
  assert.equal(jointV2SessionOptions('lab-signs100-motion-e-v1').poss1Check, undefined)
})

test('POSS-3 check: a short push is POSS-3, a sideways sweep is POSS-3pl', () => {
  const { applyPoss3Check, POSS3_SETTINGS } = load(path.resolve('src/services/landmarks/jointV2Gates.ts'))
  const withShoulders = frames => frames.map(f => { const features = [...f.features]; features[4] = .6; features[8] = .4; return { ...f, features } })
  const push = withShoulders(window(t => [t / 30000, -t / 3000]))   // 0.03 sideways = 0.15 shoulder widths
  const sweep = withShoulders(window(t => [t / 4000, 0]))           // 0.22 sideways = 1.1 shoulder widths
  const plural = { requestId: 'r', label: 'POSS-3pl', score: .95, accepted: true, top3: [] }
  const a = applyPoss3Check(push, plural)
  assert.equal(a.prediction.label, 'POSS-3'); assert.equal(a.prediction.score, .95); assert.equal(a.poss3.resolvedTo, 'POSS-3')
  assert.ok(a.poss3.sideways <= POSS3_SETTINGS.maxSideways)
  assert.equal(applyPoss3Check(sweep, plural).prediction.label, 'POSS-3pl')
  assert.equal(applyPoss3Check(sweep, { ...plural, label: 'POSS-3' }).prediction.label, 'POSS-3pl')
  assert.equal(applyPoss3Check(push, { ...plural, label: 'POSS-2' }).poss3, null)
})

test('POSS-3 check runs in the joint v2 Signs and All modes only (off for joint v3: fitted to the owner)', () => {
  assert.equal(jointV2SessionOptions('lab-joint-v2-signs').poss3Check, true)
  assert.equal(jointV2SessionOptions('lab-joint-v2-all').poss3Check, true)
  for (const v of ['v2', 'v3']) assert.equal(jointV2SessionOptions(`lab-joint-${v}-letters`).poss3Check, undefined)
  assert.equal(jointV2SessionOptions('lab-joint-v3-signs').poss3Check, false)
  assert.equal(jointV2SessionOptions('lab-joint-v3-all').poss3Check, false)
})
