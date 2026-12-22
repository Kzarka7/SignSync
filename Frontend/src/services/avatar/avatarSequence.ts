// Plans and times a sequence of sign clips for the 3D avatar. Pure logic (no
// three.js), so it is unit-tested; the viewer (avatarViewer.ts) turns the
// commands into AnimationMixer crossfades.
//
// Each baked sign clip starts and ends in the same relaxed pose: a lead-in
// (rest -> sign) and a lead-out (sign -> rest). In a sentence, signs in the
// middle skip their lead-in and stop before their lead-out, so the arms flow
// from sign to sign instead of dropping to rest every time. The lead lengths
// come from the avatar manifest (Blender sidecar); without them every sign
// plays whole.

export interface ClipTiming {
  duration: number
  leadIn: number | null
  leadOut: number | null
}

export interface Segment {
  /** Position in the label list given to planSequence (for caption highlight). */
  index: number
  label: string
  /** Clip-time window to play, in seconds. */
  from: number
  to: number
  /** Crossfade into this segment, in clip seconds. */
  fade: number
}

export const BLEND = 0.2        // crossfade between two signs
export const ENTRY_FADE = 0.25  // from the idle pose into the first sign
export const REST_FADE = 0.3    // back to the idle pose
export const MIN_CORE = 0.4     // shortest part of a clip worth playing after trimming leads
export const LOOP_PAUSE = 0.6   // rest between repeats in loop mode

// A four-second breath raises the chest by at most four millimetres.
// Use wall time so changing sign speed never changes the resting rhythm.
export function restingChestLift(elapsedMs: number) {
  return 0.002 * (1 - Math.cos(Math.PI * elapsedMs / 2000))
}

export function planSequence(labels: readonly string[], clips: Readonly<Record<string, ClipTiming>>, blend = BLEND): { segments: Segment[]; missing: string[] } {
  const missing: string[] = []
  const kept: { index: number; label: string; clip: ClipTiming }[] = []
  labels.forEach((label, index) => {
    const clip = clips[label]
    if (clip && clip.duration > 0) kept.push({ index, label, clip })
    else missing.push(label)
  })
  const segments: Segment[] = []
  kept.forEach(({ index, label, clip }, k) => {
    let from = k > 0 && clip.leadIn != null ? clip.leadIn : 0
    let to = k < kept.length - 1 && clip.leadOut != null ? clip.duration - clip.leadOut : clip.duration
    if (to - from < MIN_CORE) { from = 0; to = clip.duration }
    const length = to - from
    const fade = k === 0 ? Math.min(ENTRY_FADE, length / 2) : Math.min(blend, length / 2, (segments[k - 1].to - segments[k - 1].from) / 2)
    segments.push({ index, label, from, to, fade })
  })
  return { segments, missing }
}

export type RunnerCommand =
  | { type: 'play'; segment: Segment }
  | { type: 'rest'; fade: number }

export type RunnerEvent =
  | { type: 'signStart'; index: number }
  | { type: 'finished' }

export interface RunnerStep {
  commands: RunnerCommand[]
  events: RunnerEvent[]
}

/**
 * Walks the segments in clip time. update(dt) takes clip seconds (real
 * seconds x speed), so speed changes need nothing here. A segment hands
 * over to the next one `next.fade` seconds before its end, so the
 * crossfade finishes exactly when it ends.
 */
export class SequenceRunner {
  private k = -1
  private t = 0
  private pausing = false
  private finished = false

  constructor(readonly segments: readonly Segment[], readonly loop = false) {}

  get done() { return this.finished }

  start(): RunnerStep {
    if (!this.segments.length) {
      this.finished = true
      return { commands: [], events: [{ type: 'finished' }] }
    }
    return this.enter(0, 0)
  }

  update(dt: number): RunnerStep {
    const step: RunnerStep = { commands: [], events: [] }
    if (this.finished || this.k < 0 || !(dt > 0)) return step
    this.t += dt
    for (;;) {
      if (this.pausing) {
        if (this.t < LOOP_PAUSE) return step
        this.pausing = false
        merge(step, this.enter(0, this.t - LOOP_PAUSE))
        continue
      }
      const seg = this.segments[this.k]
      const length = seg.to - seg.from
      const next = this.segments[this.k + 1]
      if (next) {
        const handoff = length - next.fade
        if (this.t < handoff) return step
        merge(step, this.enter(this.k + 1, this.t - handoff))
        continue
      }
      if (this.t < length) return step
      step.commands.push({ type: 'rest', fade: REST_FADE })
      if (this.loop) {
        this.pausing = true
        this.t -= length
        continue
      }
      this.finished = true
      step.events.push({ type: 'finished' })
      return step
    }
  }

  private enter(k: number, t: number): RunnerStep {
    this.k = k
    this.t = t
    const segment = this.segments[k]
    return { commands: [{ type: 'play', segment }], events: [{ type: 'signStart', index: segment.index }] }
  }
}

function merge(into: RunnerStep, from: RunnerStep) {
  into.commands.push(...from.commands)
  into.events.push(...from.events)
}
