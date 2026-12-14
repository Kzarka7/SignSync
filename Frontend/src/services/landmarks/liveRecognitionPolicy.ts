import { getRecognitionSettings } from '../recognitionSettings'

// Promoted 2026-11-25: 43 Similar Signs motion E (sign-motion-cues-v1 + BiGRU) replaces the v1 baseline.
export const LIVE_SIGNS_MODEL = 'lab-signs43-motion-e'
export const LIVE_MOTION_PROFILE = 'motion-e' as const

// Live Conversation model (owner 2026-12-14): joint v3 All is Live's only model. Signs, IX/POSS pronouns and A–Z come
// from one model in one stream (no Signs / Fingerspelling buttons), with the Lab's joint session options (motion checks,
// letter hold gate, POSS-1 / POSS-3 checks; jointV2Gates.ts). Owner's camera test 12-13: letters 121/125, signs 450/495.
//
// ROLLBACK: set LIVE_MODEL_PROFILE to 'legacy' to bring back 100 Signs v1 + Alphabet A–Z v3 with the Signs /
// Fingerspelling buttons, exactly as before 2026-12-14. Nothing else needs to change.
export type LiveModelProfile = 'joint-v3' | 'legacy'
export const LIVE_MODEL_PROFILE = 'joint-v3' as LiveModelProfile
export const LIVE_SINGLE_MODEL = LIVE_MODEL_PROFILE === 'joint-v3'
export const LIVE_JOINT_MODEL = 'lab-joint-v3-all'
export const LIVE_JOINT_LABEL = 'Joint v3'

// Legacy Live models (profile 'legacy' only). Live Conversation (owner 2026-12-03): 100 Signs v1 (recipe E, 100 outputs, no REST/IDLE; idle = no hands).
// LIVE_SIGNS_MODEL above stays the Recognition Lab baseline option.
export const LIVE_CONVERSATION_MODEL = 'lab-signs100-motion-e-v1'
export const LIVE_CONVERSATION_LABEL = '100 Signs'
// Live Conversation fingerspelling (owner 2026-12-07): Alphabet A-Z v3 (recipe E + IDLE_MOVEMENT transitions, with
// the R/U/V, B/F, A/S, N/M and K/P handshape tiebreaks in the backend) on the fingerspelling path (fingerspelling.ts),
// the same session options as its Recognition Lab mode.
export const LIVE_FINGERSPELLING_MODEL = 'lab-alphabet-motion-e-v3'
export const LIVE_FINGERSPELLING_LABEL = 'Alphabet A–Z v3'

/** The model Live (and the Live Test page) runs for a mode; the mode only matters in the legacy profile. */
export const liveModelFor = (mode: 'signs' | 'fingerspelling') =>
  LIVE_SINGLE_MODEL ? LIVE_JOINT_MODEL : mode === 'fingerspelling' ? LIVE_FINGERSPELLING_MODEL : LIVE_CONVERSATION_MODEL
export const liveLabelFor = (mode: 'signs' | 'fingerspelling') =>
  LIVE_SINGLE_MODEL ? LIVE_JOINT_LABEL : mode === 'fingerspelling' ? LIVE_FINGERSPELLING_LABEL : LIVE_CONVERSATION_LABEL

// Shared by Live Conversation and Recognition Lab. Repeated labels are allowed
// after fresh confirmation in a new segment, without a cross-segment label latch.
export const LIVE_RECOGNITION_POLICY = {
  recognitionMode: 'segmented',
  segmentAcceptance: 'confirmation',
} as const

export function getRecognitionConfirmation() {
  const { minimumConfidence, acceptanceMs } = getRecognitionSettings()
  const strideMs = 150
  const confirmationWindows = Math.max(2, Math.ceil(acceptanceMs / strideMs))
  return {
    minimumConfidence: minimumConfidence / 100,
    waitForConfirmation: true,
    settings: {
      strideMs,
      confirmationMs: acceptanceMs,
      confirmationWindows,
      confirmationHistory: confirmationWindows + 2,
    },
  }
}


// Live sign -> text (owner 2026-12-14, "2026-12-14 Sentence Construction Plan"): 'utterance' collects confirmed signs
// into one utterance, reads each sign in context (TWO/V, WAVE_GREETING -> HELLO or GOODBYE) and sends one sentence
// when the signer stops (useSignedUtterance). ROLLBACK: 'per-sign' brings back one message per sign, as before.
export type LiveSentenceMode = 'utterance' | 'per-sign'
export const LIVE_SENTENCE_MODE = 'utterance' as LiveSentenceMode
