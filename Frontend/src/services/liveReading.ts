import { t } from '../i18n'

// What the recognizer is doing with the signer's hands right now, for the
// Signer card's dots and the subtitle's status line.
//   off      recognition is not running
//   waiting  running, but no hand is being read (hands down, or up and still)
//   reading  a gesture segment is open, a sign is confirming, or signs are
//            collected and the sentence has not formed yet
export type ReadingPhase = 'off' | 'waiting' | 'reading'

export interface ReadingInput {
  running: boolean
  // A gesture segment is open (capture.signing).
  signing: boolean
  // The last recognition decision is still confirming a sign.
  confirming: boolean
  // Signs collected for a sentence that has not been finalized.
  pendingSigns: number
}

export function readingPhase({ running, signing, confirming, pendingSigns }: ReadingInput): ReadingPhase {
  if (!running) return 'off'
  return signing || confirming || pendingSigns > 0 ? 'reading' : 'waiting'
}

// Decision reasons from the recognition diagnostics that mean "a sign is on
// its way but not final yet".
const CONFIRMING = new Set(['confirming', 'gesture_confirmed_waiting_completion', 'gesture_preview'])
export const isConfirmingReason = (reason: string | null | undefined) => !!reason && CONFIRMING.has(reason)

// One short line under the subtitle so the signer (and staff) can see the
// recognizer is working before anything prints. null: nothing to say.
export function liveStatus({ phase, handsVisible, pendingSigns, staffListening, staffHearing }: {
  phase: ReadingPhase
  handsVisible: boolean
  pendingSigns: number
  staffListening: boolean
  staffHearing: boolean
}): string | null {
  if (staffListening) return staffHearing ? t('Hearing staff · the text appears when they stop') : t('Listening to staff')
  if (phase === 'reading') {
    return pendingSigns > 0 ? t('Reading signs · {count} so far', { count: pendingSigns }) : t('Reading a sign…')
  }
  if (phase === 'waiting') return handsVisible ? t('Hands seen · ready for a sign') : t('Waiting for the signer’s hands')
  return null
}
