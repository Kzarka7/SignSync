import type { ParseState } from './signsToText'

// Decides when the signer has finished an utterance, so its signs are read
// as one sentence. Signals, strongest first:
//   - the page ends it (recognition stopped, staff replies): end()
//   - hands down (no hands in view) for `handsDownMs`, unless the sentence
//     is clearly unfinished (IX-1 WANT ...), which waits for its pause
//   - no new sign for a pause that depends on the sentence so far:
//     terminal (THANK_YOU, a question word at the end) < complete < incomplete
//   - `maxSigns` signs in one utterance
// Starting values; tune them against recorded camera runs.

export const UTTERANCE_END_SETTINGS = {
  handsDownMs: 700,
  pauseTerminalMs: 800,
  pauseCompleteMs: 1200,
  pauseIncompleteMs: 2500,
  maxSigns: 12,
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
  function armHands() {
    cancel(handsTimer); handsTimer = null
    if (handsDown && signs && classify() !== 'incomplete') handsTimer = clock.setTimeout(() => finish('hands-down'), settings.handsDownMs)
  }

  return {
    // A sign was added (or replaced) in the utterance; call after the readings are updated.
    signAdded() {
      signs++
      if (signs >= settings.maxSigns) { finish('max-signs'); return }
      cancel(pauseTimer)
      pauseTimer = clock.setTimeout(() => finish('pause'), pauseFor(classify(), settings))
      armHands()
    },
    setHandsDown(down: boolean) {
      if (down === handsDown) return
      handsDown = down
      armHands()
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
