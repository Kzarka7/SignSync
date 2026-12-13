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
export const WITHDRAWAL_SETTINGS = { drop: .15 } as const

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

export const isWithdrawing = (frames: FeatureFrame[]) => (withdrawalDrop(frames) ?? 0) >= WITHDRAWAL_SETTINGS.drop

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
export function jointV2SessionOptions(mode: string): { staticMotionCheck?: boolean; motionProfile?: MotionProfile;
  letterHoldGate?: boolean; noReemitWhileWithdrawing?: boolean; raisedHandRestart?: boolean } {
  if (JOINT_LETTERS.has(mode)) return { motionProfile: 'motion-e' }
  if (!JOINT_SIGNS.has(mode) && !JOINT_ALL.has(mode)) return {}
  return { staticMotionCheck: true, motionProfile: 'motion-e', noReemitWhileWithdrawing: true,
    ...(JOINT_ALL.has(mode) ? { letterHoldGate: true } : {}),
    // Joint v3 All only (owner 2026-12-13): after a switch or a repeat with the hand still up, the next sign starts a
    // segment without shaking the hand (gestureSegmentation.ts RAISED_HAND_RESTART).
    ...(mode === JOINT_V3_MODES.all ? { raisedHandRestart: true } : {}) }
}

