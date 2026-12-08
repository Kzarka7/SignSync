// Groups recognized signs into one utterance: signs keep arriving while the
// signer is mid-sentence, and the run is flushed once no new sign has been
// confirmed for `pauseMs` (or when recognition stops). Speaking each sign
// the moment it lands sounds choppy and cuts off the previous word.
export const SIGN_UTTERANCE_PAUSE_MS = 1500

type Timers = {
  setTimeout: (callback: () => void, ms: number) => unknown
  clearTimeout: (handle: unknown) => void
}

export function createSignUtteranceBuffer(
  onFlush: (labels: string[]) => void,
  { pauseMs = SIGN_UTTERANCE_PAUSE_MS, timers }: { pauseMs?: number; timers?: Timers } = {},
) {
  const clock: Timers = timers ?? {
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    clearTimeout: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
  }
  let labels: string[] = []
  let timer: unknown = null

  function cancelTimer() {
    if (timer !== null) clock.clearTimeout(timer)
    timer = null
  }

  function flush() {
    cancelTimer()
    if (!labels.length) return
    const run = labels
    labels = []
    onFlush(run)
  }

  return {
    add(label: string) {
      labels.push(label)
      cancelTimer()
      timer = clock.setTimeout(flush, pauseMs)
    },
    // A composed sign replaces its first part (FATHER -> PARENTS) if that part
    // has not been spoken yet; otherwise it is said as a new sign.
    replace(previousLabels: readonly string[], label: string) {
      const last = labels.length - 1
      if (last >= 0 && previousLabels.includes(labels[last])) labels[last] = label
      else labels.push(label)
      cancelTimer()
      timer = clock.setTimeout(flush, pauseMs)
    },
    flush,
    clear() {
      cancelTimer()
      labels = []
    },
    get pending(): readonly string[] {
      return labels
    },
  }
}
