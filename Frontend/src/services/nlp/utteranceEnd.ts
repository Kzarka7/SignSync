import type { ParseState } from './signsToText'

// Decides when the signer has finished an utterance, so its signs are read
// as one sentence. Signals, strongest first:
//   - the page ends it (recognition stopped, staff replies): end()
//   - hands down (no hands in view) for `handsDownMs`, unless the sentence
//     is clearly unfinished (IX-1 WANT ...), which waits for its pause
//   - no new sign for a pause that depends on the sentence so far:
//     terminal (THANK_YOU, a question word at the end) < complete < incomplete.
//     The pause counts only while no sign is being made (setSigning): on the
//     2026-12-13 camera runs confirmed signs land ~2.2 s apart even with the
//     hands up, so a pause counted from each confirmation cut every sentence.
//   - `maxSigns` signs in one utterance
// Starting values; tune them against recorded camera runs.

export const UTTERANCE_END_SETTINGS = {
  // Plan D3 (owner, 2026-12-21): 700 -> 900 ms. Signers who drop their hands between signs were cut off mid-sentence;
  // on the owner's recordings 900 ms cut split/merged sentences from 26.8% to 19.7% for about 0.2 s more wait.
  handsDownMs: 900,
  pauseTerminalMs: 800,
  pauseCompleteMs: 1200,
  pauseIncompleteMs: 2500,
  // A single sign that is not a whole answer (not YES/NO/THANK_YOU...) may be the start of a sentence signed with rests:
  // hands down or a pause ends it only after this long (owner 2026-12-15 Q5; "You." / "Go." / "Where?" were one sentence).
  singleSignWaitMs: 2000,
  maxSigns: 12,
  // Longest wait while a sign is being made, in case its segment never closes.
  maxSigningHoldMs: 6000,
}
export type UtteranceEndSettings = typeof UTTERANCE_END_SETTINGS
export type UtteranceEndReason = 'pause' | 'hands-down' | 'max-signs' | 'ended'

type Timers = {
  setTimeout: (callback: () => void, ms: number) => unknown
  clearTimeout: (handle: unknown) => void
}

export function pauseFor(state: ParseState, settings: UtteranceEndSettings = UTTERANCE_END_SETTINGS) {
  return state === 'terminal' ? settings.pauseTerminalMs : state === 'incomplete' ? settings.pauseIncompleteMs : settings.pauseCompleteMs
}

export function createUtteranceEndDetector({ onEnd, classify, timers, settings = UTTERANCE_END_SETTINGS }: {
  onEnd: (reason: UtteranceEndReason) => void
  // How the utterance so far stands as a sentence (parseState of its readings).
  classify: () => ParseState
  timers?: Timers
  settings?: UtteranceEndSettings
}) {
  const clock: Timers = timers ?? {
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    clearTimeout: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
  }
  let signs = 0
  let handsDown = false
  let signing = false
  let pauseTimer: unknown = null
  let handsTimer: unknown = null

  const cancel = (timer: unknown) => { if (timer !== null) clock.clearTimeout(timer) }
  function finish(reason: UtteranceEndReason) {
    cancel(pauseTimer); cancel(handsTimer)
    pauseTimer = handsTimer = null
    if (!signs) return
    signs = 0
    onEnd(reason)
  }
  // One sign so far that is complete but not terminal: wait for the rest of a sentence signed with rests.
  const opening = () => signs === 1 && classify() === 'complete'
  function armHands() {
    cancel(handsTimer); handsTimer = null
    if (handsDown && signs && classify() !== 'incomplete')
      handsTimer = clock.setTimeout(() => finish('hands-down'), opening() ? settings.singleSignWaitMs : settings.handsDownMs)
  }
  // The pause counts only while no sign is being made; during a sign only the
  // long safety limit runs, in case a segment never closes.
  function armPause() {
    cancel(pauseTimer); pauseTimer = null
    if (signs) pauseTimer = clock.setTimeout(() => finish('pause'), signing ? settings.maxSigningHoldMs
      : opening() ? Math.max(settings.singleSignWaitMs, pauseFor(classify(), settings)) : pauseFor(classify(), settings))
  }

  return {
    // A sign was added (or replaced) in the utterance; call after the readings are updated.
    signAdded() {
      signs++
      if (signs >= settings.maxSigns) { finish('max-signs'); return }
      armPause()
      armHands()
    },
    setHandsDown(down: boolean) {
      if (down === handsDown) return
      handsDown = down
      armHands()
    },
    // A sign is being made (the recognizer has a gesture segment open): the
    // next sign is on its way, so the pause waits until the segment closes.
    setSigning(active: boolean) {
      if (active === signing) return
      signing = active
      armPause()
    },
    // Ends the utterance now (recognition stopped, staff replies).
    end() { finish('ended') },
    // Drops the utterance without ending it.
    clear() {
      cancel(pauseTimer); cancel(handsTimer)
      pauseTimer = handsTimer = null
      signs = 0
    },
    get building() { return signs > 0 },
  }
}
