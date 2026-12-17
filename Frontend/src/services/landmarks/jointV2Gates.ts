import type { SignPrediction } from '../../types/message'
import type { FeatureFrame } from './continuousRecognition'
import { holdMotion } from './numberHold'
import { SIGN_MOTION_SETTINGS, STATIC_NUMBERS, type MotionProfile } from './signMotionEvidence'

// Recognition Lab only: rules for the EXPERIMENTAL joint models (100 signs + 12 IX/POSS + A–Z): joint v2 (backend
// app/joint_v2_recognition.py) and joint v3 "matched" (app/joint_v3_recognition.py), which share these rules.
// Live never uses them.

const isLetter = (label: string) => /^[A-Z]$/.test(label)
// J and Z are drawn in the air: their motion is the letter.
const MOVING_LETTERS: ReadonlySet<string> = new Set(['J', 'Z'])

export type LetterHoldSettings = { steadyMs: number; steadyTravel: number; minFrames: number; pairMinScore: number;
  exempt: readonly string[] }
// Tuned 2026-12-12 on the owner's 12-10 joint v2 All-mode camera runs (replayed offline). The steady-number values
// (300 ms, travel .07) dropped 8 of 126 correctly held letters: fingerspelling holds move a little more and settle
// sooner than a number hold. Held letters' end travel had median .037; letters wrongly on top while signing
// (LEFT->L, MONDAY->M...) had median .29, 10th percentile .107. Travel .12 over 200 ms drops 1 of 126 letters and
// still removes 5 of the 8 letters emitted during the sign runs.
export const LETTER_HOLD_SETTINGS: LetterHoldSettings = { steadyMs: 200, steadyTravel: .12, minFrames: 5,
  pairMinScore: SIGN_MOTION_SETTINGS.pairMinScore, exempt: [...MOVING_LETTERS] }

export type LetterHoldDecision =
  | 'letter_hold_ready'       // a held letter: accepted as the letter
  | 'letter_moving_use_sign'  // the hand travels at the end: letters masked, best sign taken
  | 'held_letter_over_sign'   // held still, a moving sign on top: the letter is taken
  | 'awaiting_steady_letter'  // a letter on top but the end hold cannot be measured yet
  | 'letter_motion_exempt'    // J or Z

export type LetterHoldEvidence = {
  decision: LetterHoldDecision
  modelLabel: string
  displacement: number | null
  steady: boolean
  resolvedTo?: string
}

/**
 * All mode's letter hold gate: a letter is its handshape held still, so a letter label is accepted only when
 * the hand is steady at the end of the window. It uses the steady-number measure (holdMotion, as
 * `awaiting_steady_number`) with the letter settings in LETTER_HOLD_SETTINGS: displacement at most steadyTravel over
 * the last steadyMs.
 *  - Letter on top, steady: the letter. J and Z are exempt.
 *  - Letter on top, measurable travel at the end: letters are masked and the backend's best sign is taken with
 *    its own score (not renormalised), so a sign the model barely supports stays below the threshold.
 *  - Letter on top, end hold not measurable: blocked until it is ('awaiting_steady_letter').
 *  - Sign on top, steady, a letter with at least pairMinScore: the letter, with its own score. Numbers keep their
 *    own hold rule and are never replaced.
 * Needs `familyBest` from the backend (All mode only); other predictions pass through with null evidence.
 */
export function applyLetterHoldGate(frames: FeatureFrame[], prediction: SignPrediction,
  settings: LetterHoldSettings = LETTER_HOLD_SETTINGS): { prediction: SignPrediction; letterHold: LetterHoldEvidence | null } {
  const exempt = new Set(settings.exempt)
  const best = prediction.familyBest
  if (!best || prediction.rejectionReason) return { prediction, letterHold: null }
  const modelLabel = prediction.label
  const letterOnTop = isLetter(modelLabel)
  if (!letterOnTop && (STATIC_NUMBERS.has(modelLabel) || best.letter.score < settings.pairMinScore
    || exempt.has(best.letter.label))) return { prediction, letterHold: null }
  if (letterOnTop && exempt.has(modelLabel))
    return { prediction, letterHold: { decision: 'letter_motion_exempt', modelLabel, displacement: null, steady: false } }
  const { displacement } = holdMotion(frames, settings.steadyMs, settings.minFrames)
  const steady = displacement !== null && displacement <= settings.steadyTravel
  const evidence = { modelLabel, displacement, steady }
  const swap = (choice: { label: string; score: number; accepted: boolean }) => ({
    ...prediction, label: choice.label, score: choice.score, accepted: choice.accepted })
  if (letterOnTop) {
    if (steady) return { prediction, letterHold: { ...evidence, decision: 'letter_hold_ready' } }
    if (displacement === null) return { prediction, letterHold: { ...evidence, decision: 'awaiting_steady_letter' } }
    return { prediction: swap(best.sign),
      letterHold: { ...evidence, decision: 'letter_moving_use_sign', resolvedTo: best.sign.label } }
  }
  if (!steady) return { prediction, letterHold: null }
  return { prediction: swap(best.letter),
    letterHold: { ...evidence, decision: 'held_letter_over_sign', resolvedTo: best.letter.label } }
}

/** A sign that is a handshape held still: a letter other than J/Z, or a static number (not TEN, which tilts). */
// A held sign's repeat counts once the hand clearly left it since it was accepted: the handshape (wrist-relative
// joint travel) or the wrist moved at least this far from the accepted pose. Tuned on replays of the 12-10 runs.
export const HELD_REPEAT_DEPARTURE = { shapeTravel: .15, wristTravel: .15 }
export const isHeldSign = (label: string) => isLetter(label) ? !MOVING_LETTERS.has(label) : STATIC_NUMBERS.has(label)

// The segmenter's withdrawal evidence (gestureSegmentation.ts: the wrist drops at least .15 in shoulder units).
// tailMs / settledDescent / restY (owner 2026-12-15, "2026-12-15 Live Sign Acceptance Plan" step 4): a drop alone also
// vetoed signs placed lower than the sign before them (WAVE_GREETING then POSS-1 or IX-1 on the chest). Measured on
// the 12-13 camera runs (shoulder widths, y down): a hand going back to rest is still falling just before it leaves
// the view (last 150 ms: median .11, 86% >= .03), while accepted signs had settled (median .01). No accepted sign
// ended lower than 1.13, so a hand that settles below restY is at rest.
export const WITHDRAWAL_SETTINGS = { drop: .15, tailMs: 150, settledDescent: .03, restY: 1.15 } as const

/**
 * Joint v2 modes: a further sign from the same segment is not emitted while the signing hand withdraws, i.e. its
 * wrist ends at least WITHDRAWAL_SETTINGS.drop below its highest point in the new sign's frames (image y grows
 * downward). Returns the largest such drop over the tracked hands, or null when no hand is tracked twice.
 */
export function withdrawalDrop(frames: FeatureFrame[]): number | null {
  let drop: number | null = null
  for (const offset of [36, 100]) {
    const ys = frames.filter(frame => frame.valid && frame.features[offset] === 1).map(frame => frame.features[offset + 2])
    if (ys.length < 2) continue
    drop = Math.max(drop ?? 0, ys[ys.length - 1] - Math.min(...ys))
  }
  return drop
}

export type WithdrawalCheck = { drop: number; tailDescent: number | null; endY: number | null; withdrawing: boolean }

/**
 * The hand is withdrawing to rest when it dropped (withdrawalDrop >= drop) and is either still falling at the end
 * (tailDescent >= settledDescent over the last tailMs) or has settled below restY. A sign placed lower than the
 * one before it drops and then settles in the signing space, so it is not a withdrawal.
 */
export function checkWithdrawal(frames: FeatureFrame[], settings: typeof WITHDRAWAL_SETTINGS = WITHDRAWAL_SETTINGS): WithdrawalCheck | null {
  const drop = withdrawalDrop(frames)
  if (drop === null) return null
  let tailDescent: number | null = null, endY: number | null = null
  const end = frames[frames.length - 1]?.timestamp ?? 0
  for (const offset of [36, 100]) {
    const tracked = frames.filter(frame => frame.valid && frame.features[offset] === 1)
    if (tracked.length < 2) continue
    const last = tracked[tracked.length - 1], tail = tracked.filter(frame => frame.timestamp >= end - settings.tailMs)
    endY = Math.max(endY ?? -Infinity, last.features[offset + 2])
    if (tail.length >= 2) tailDescent = Math.max(tailDescent ?? -Infinity, last.features[offset + 2] - tail[0].features[offset + 2])
  }
  // A hand tracked too briefly at the end to measure is more likely leaving the view: treat it as falling.
  const falling = tailDescent === null || tailDescent >= settings.settledDescent
  const atRest = endY !== null && endY >= settings.restY
  return { drop, tailDescent, endY, withdrawing: drop >= settings.drop && (falling || atRest) }
}

export const isWithdrawing = (frames: FeatureFrame[]) => checkWithdrawal(frames)?.withdrawing ?? false

// POSS-1 (flat hand placed on the chest) vs PLEASE (flat hand circling on the chest): the joint models read the owner's
// POSS-1 as PLEASE at ~1.00. Measured 2026-12-14 (SignSync Dataset/experiments/poss_motion_check): the dominant wrist's
// path in the last 300 ms, divided by shoulder width, at most .158 = POSS-1, above = PLEASE. Training live crops
// 135/140 (folds 100 / 88 / 100%), owner camera windows 12-10 10/10 and 12-13 10/10.
export const POSS1_SETTINGS = { tailMs: 300, maxTailPath: .158 } as const
const SHOULDER_X = [4, 8] as const

// The dominant hand (the slot tracked most, at least 3 frames) and the median shoulder width, as the Python measure.
function wristTrack(frames: FeatureFrame[]): { track: FeatureFrame[]; offset: number; span: number } | null {
  const valid = frames.filter(frame => frame.valid)
  let track: FeatureFrame[] = []
  let offset = 36
  for (const slot of [36, 100]) {
    const present = valid.filter(frame => frame.features[slot] === 1)
    if (present.length > 2 && present.length > track.length) { track = present; offset = slot }
  }
  if (!track.length) return null
  const spans = valid.map(frame => Math.abs(frame.features[SHOULDER_X[0]] - frame.features[SHOULDER_X[1]])).sort((a, b) => a - b)
  const span = (spans.length % 2 ? spans[(spans.length - 1) / 2] : (spans[spans.length / 2 - 1] + spans[spans.length / 2]) / 2) || 1
  return { track, offset, span }
}

/** Path of the dominant hand's wrist over the last `ms`, in shoulder widths. */
export function tailWristPath(frames: FeatureFrame[], ms: number): number | null {
  const found = wristTrack(frames)
  if (!found) return null
  const { track, offset, span } = found
  const end = track[track.length - 1].timestamp
  let path = 0
  for (let i = 1; i < track.length; i++) {
    if (track[i].timestamp < end - ms) continue
    path += Math.hypot(track[i].features[offset + 1] - track[i - 1].features[offset + 1],
      track[i].features[offset + 2] - track[i - 1].features[offset + 2]) / span
  }
  return path
}

export type Poss1Evidence = { modelLabel: string; tailPath: number | null; resolvedTo?: string }

/**
 * Joint Signs and All modes: PLEASE with a still hand at the end becomes POSS-1, POSS-1 with a moving hand becomes
 * PLEASE (POSS1_SETTINGS). The label changes, the score and acceptance stay (the model is sure of the pair, the
 * movement decides which one). Other labels pass through with null evidence.
 */
export function applyPoss1Check(frames: FeatureFrame[], prediction: SignPrediction):
  { prediction: SignPrediction; poss1: Poss1Evidence | null } {
  if (prediction.rejectionReason || (prediction.label !== 'PLEASE' && prediction.label !== 'POSS-1')) return { prediction, poss1: null }
  const tailPath = tailWristPath(frames, POSS1_SETTINGS.tailMs)
  const evidence: Poss1Evidence = { modelLabel: prediction.label, tailPath }
  if (tailPath === null) return { prediction, poss1: evidence }
  const label = tailPath <= POSS1_SETTINGS.maxTailPath ? 'POSS-1' : 'PLEASE'
  if (label === prediction.label) return { prediction, poss1: evidence }
  return { prediction: { ...prediction, label }, poss1: { ...evidence, resolvedTo: label } }
}

// Handshape checks (joint v3 All, owner 2026-12-15, "2026-12-15 Continuous Signing and Sentence Plan"), measured on the
// accepted signs of the 7 drill runs of 2026-12-13 (raw window frames, hand sizes = wrist to middle knuckle):
//   - HELP (fist resting on the other, flat hand: both hands up) vs TEN (one hand): HELP had both hands in 58-92% of its
//     frames, TEN in 0-14%. Live 12-15: HOW CAN I HELP YOU read HELP as TEN (99.4%) every time.
//   - NO (index and middle together, closing onto the thumb) vs V/TWO (index and middle spread, thumb away): NO's
//     index-middle gap .13-.18 with the thumb touching the index (closest .09-.17); V's gap .35-.47, thumb >= .45.
//     Live 12-15: IX-1 NO OKAY read NO as V (TWO).
// Label only, like the POSS checks.
export const HANDSHAPE_CHECK_SETTINGS = { helpBothHands: .4, noFingerGap: .25, noThumbTouch: .22 } as const

export type HandshapeEvidence = { modelLabel: string; bothHands?: number; fingerGap?: number | null; thumbTouch?: number | null;
  resolvedTo?: string }

const median = (values: number[]) => values.length ? [...values].sort((a, b) => a - b)[values.length >> 1] : null

/** TEN with both hands up becomes HELP; V or TWO with the fingers together and closing onto the thumb becomes NO. */
export function applyHandshapeChecks(frames: FeatureFrame[], prediction: SignPrediction):
  { prediction: SignPrediction; handshape: HandshapeEvidence | null } {
  if (prediction.rejectionReason || !['TEN', 'V', 'TWO'].includes(prediction.label)) return { prediction, handshape: null }
  const valid = frames.filter(frame => frame.valid)
  if (!valid.length) return { prediction, handshape: null }
  const relabel = (label: string, evidence: HandshapeEvidence) => label === prediction.label ? { prediction, handshape: evidence }
    : { prediction: { ...prediction, label }, handshape: { ...evidence, resolvedTo: label } }
  if (prediction.label === 'TEN') {
    const bothHands = valid.filter(frame => frame.features[36] === 1 && frame.features[100] === 1).length / valid.length
    return relabel(bothHands >= HANDSHAPE_CHECK_SETTINGS.helpBothHands ? 'HELP' : 'TEN', { modelLabel: 'TEN', bothHands })
  }
  // The signing hand: the one in view in more frames.
  const right = valid.filter(frame => frame.features[100] === 1).length, left = valid.filter(frame => frame.features[36] === 1).length
  const offset = right >= left ? 101 : 37
  const joint = (frame: FeatureFrame, j: number) => [frame.features[offset + j * 3], frame.features[offset + j * 3 + 1]]
  const gap = (frame: FeatureFrame, a: number, b: number) => {
    const [ax, ay] = joint(frame, a), [bx, by] = joint(frame, b), [wx, wy] = joint(frame, 0), [mx, my] = joint(frame, 9)
    return Math.hypot(ax - bx, ay - by) / Math.max(1e-3, Math.hypot(wx - mx, wy - my))
  }
  const hand = valid.filter(frame => frame.features[offset - 1] === 1)
  if (!hand.length) return { prediction, handshape: null }
  const fingerGap = median(hand.map(frame => gap(frame, 8, 12)))
  const thumbTouch = Math.min(...hand.map(frame => gap(frame, 4, 8)))
  const no = fingerGap !== null && fingerGap < HANDSHAPE_CHECK_SETTINGS.noFingerGap && thumbTouch < HANDSHAPE_CHECK_SETTINGS.noThumbTouch
  return relabel(no ? 'NO' : prediction.label, { modelLabel: prediction.label, fingerGap, thumbTouch })
}

// POSS-3 (palm pushed out to one side) vs POSS-3pl (palm sweeping sideways across): every model, the standalone IX/POSS
// one included, reads the owner's POSS-3 as POSS-3pl. Measured 2026-12-14 (experiments/poss_motion_check): the dominant
// wrist's sideways range over the window, in shoulder widths, at most .38 = POSS-3, above = POSS-3pl. Owner camera
// windows 16/17, but only 91/120 training live crops across people (one batch's POSS-3pl clips barely sweep), so this
// is EXPERIMENTAL and fitted to the owner's signing.
export const POSS3_SETTINGS = { maxSideways: .38 } as const

/** Sideways range of the dominant hand's wrist over the window, in shoulder widths. */
export function wristSidewaysRange(frames: FeatureFrame[]): number | null {
  const found = wristTrack(frames)
  if (!found) return null
  const xs = found.track.map(frame => frame.features[found.offset + 1])
  return (Math.max(...xs) - Math.min(...xs)) / found.span
}

export type Poss3Evidence = { modelLabel: string; sideways: number | null; resolvedTo?: string }

/** POSS-3pl with little sideways sweep becomes POSS-3; POSS-3 with a wide sweep becomes POSS-3pl. Label only. */
export function applyPoss3Check(frames: FeatureFrame[], prediction: SignPrediction):
  { prediction: SignPrediction; poss3: Poss3Evidence | null } {
  if (prediction.rejectionReason || (prediction.label !== 'POSS-3' && prediction.label !== 'POSS-3pl')) return { prediction, poss3: null }
  const sideways = wristSidewaysRange(frames)
  const evidence: Poss3Evidence = { modelLabel: prediction.label, sideways }
  if (sideways === null) return { prediction, poss3: evidence }
  const label = sideways <= POSS3_SETTINGS.maxSideways ? 'POSS-3' : 'POSS-3pl'
  if (label === prediction.label) return { prediction, poss3: evidence }
  return { prediction: { ...prediction, label }, poss3: { ...evidence, resolvedTo: label } }
}

export const JOINT_V2_MODES = { signs: 'lab-joint-v2-signs', letters: 'lab-joint-v2-letters', all: 'lab-joint-v2-all' } as const
export const JOINT_V3_MODES = { signs: 'lab-joint-v3-signs', letters: 'lab-joint-v3-letters', all: 'lab-joint-v3-all' } as const
const JOINT_SIGNS: ReadonlySet<string> = new Set([JOINT_V2_MODES.signs, JOINT_V3_MODES.signs])
const JOINT_LETTERS: ReadonlySet<string> = new Set([JOINT_V2_MODES.letters, JOINT_V3_MODES.letters])
const JOINT_ALL: ReadonlySet<string> = new Set([JOINT_V2_MODES.all, JOINT_V3_MODES.all])
export const isJointMode = (mode: string) => JOINT_SIGNS.has(mode) || JOINT_LETTERS.has(mode) || JOINT_ALL.has(mode)
export const isJointLettersMode = (mode: string) => JOINT_LETTERS.has(mode)
export const isJointAllMode = (mode: string) => JOINT_ALL.has(mode)

/**
 * Session options for a joint v2 mode, the single place the Lab sets them. Signs and All get the 100 Signs v1
 * path's live checks: staticMotionCheck with the 'motion-e' profile (FIVE held still vs WAVE_GREETING's wave
 * reversal: `awaiting_steady_number`, `awaiting_settled_number`, `awaiting_wave_reversal`, the TEN departure and
 * word-settle transitions) plus the no-re-emit-on-withdrawal rule; All also gets the letter hold gate.
 * Fingerspelling keeps Alphabet v3's path (motion profile, fingerspelling holds) and chains letters in one segment.
 */
export const FOLLOW_ON_CONFIRMATION_MS = 250

export function jointV2SessionOptions(mode: string): { staticMotionCheck?: boolean; motionProfile?: MotionProfile;
  letterHoldGate?: boolean; noReemitWhileWithdrawing?: boolean; raisedHandRestart?: boolean; poss1Check?: boolean; poss3Check?: boolean;
  reanchorAfterNonSign?: boolean; followOnConfirmationMs?: number; handshapeChecks?: boolean } {
  if (JOINT_LETTERS.has(mode)) return { motionProfile: 'motion-e' }
  if (!JOINT_SIGNS.has(mode) && !JOINT_ALL.has(mode)) return {}
  // No re-emit on withdrawal: joint v2 only. Off for joint v3 (Live) by the owner 2026-12-15: on joint v3 it only ever
  // blocked good signs (Live: POSS-1, IX-1, GO; 12-13 Lab: NOT_FINE, PERSON, PLEASE, LEARN) and caught no wrong one.
  const v3 = (Object.values(JOINT_V3_MODES) as string[]).includes(mode)
  // POSS-3 check: joint v2 only. Off for joint v3 (Live) 2026-12-17 ("2026-12-17 Sign Recognition Improvement Plan" 2.2):
  // fitted to the owner, it sorts other signers' POSS-3pl training crops right only 8-17 of 20 per person and Almari's
  // POSS-3 11 of 20; replaying the owner's 19 recordings without it: deployed -1, held-out fold 0 +1.
  return { staticMotionCheck: true, motionProfile: 'motion-e', ...(v3 ? {} : { noReemitWhileWithdrawing: true }), poss1Check: true, poss3Check: !v3,
    ...(JOINT_ALL.has(mode) ? { letterHoldGate: true } : {}),
    // Joint v3 All only (owner 2026-12-13): after a switch or a repeat with the hand still up, the next sign starts a
    // segment without shaking the hand (gestureSegmentation.ts RAISED_HAND_RESTART).
    // Continuous signing (owner 2026-12-15, "2026-12-15 Continuous Signing and Sentence Plan" A3 + A4, Q1): a not-a-sign
    // reading restarts the next sign after it, and a sign that follows another in the same movement needs its two
    // readings 250 ms apart. Replay: removes COMMUNICATION from IX-2 SAD WHY and 3 wrong signs from the 12-13 drills,
    // loses no correct one. Each alone made things worse (SAD read as SCHOOL).
    ...(mode === JOINT_V3_MODES.all ? { raisedHandRestart: true, reanchorAfterNonSign: true, followOnConfirmationMs: FOLLOW_ON_CONFIRMATION_MS,
      // HELP vs TEN by two hands, NO vs V/TWO by the fingers closing onto the thumb (applyHandshapeChecks).
      handshapeChecks: true } : {}) }
}

