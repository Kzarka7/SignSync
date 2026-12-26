// Plans and times a sequence of sign clips for the 3D avatar. Pure logic (no
// three.js), so it is unit-tested; the viewer (avatarViewer.ts) turns the
// commands into poses.
//
// Each baked sign clip starts and ends in the same relaxed pose: a lead-in
// (rest -> sign) and a lead-out (sign -> rest). In a sentence, signs in the
// middle skip their lead-in and stop before their lead-out, so the arms flow
// from sign to sign instead of dropping to rest every time. The lead lengths
// come from the avatar manifest (Blender sidecar); without them every sign
// plays whole.
//
// How long the change from one sign to the next takes depends on how far the
// hands have to go (the viewer measures it on the clips): 0.2 s when they are
// close, up to 0.4 s when they are far apart, so the arms don't jump. Two equal
// letters or numbers in a row stand at the same place ("Ella", "Room 55"); a small
// dip between them shows that there are two.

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
  /** Length of the change into this segment, in clip seconds. */
  fade: number
  /** The change begins this long before the segment before it ends... */
  tail: number
  /** ...and this segment waits in its first pose this long after the change has begun, so nothing of either sign is lost. */
  wait: number
  /** The change starts and stops softly (long ways); short ones are a plain crossfade. */
  eased: boolean
  /** Share of the resting pose in the middle of the change: the hand dips and comes back up. 0 = none. */
  dip: number
}

/** A moment of a clip: the last pose of one sign, the first pose of the next. */
export interface ClipMoment { label: string; time: number }
/** How far the farther hand has to travel between two moments, in metres. */
export type HandWay = (from: ClipMoment, to: ClipMoment) => number

export const BLEND = 0.2        // change between two signs when the hands are close
export const LONG_BLEND = 0.4   // and when they are far apart
const NEAR = 0.15               // metres; up to here a change takes BLEND
const PER_METRE = 0.8           // seconds more for every further metre: LONG_BLEND is reached at 40 cm
const LONG_OVERLAP = 0.1        // how much of each sign still plays during a long change
export const LETTER_DIP = 0.09  // share of the resting pose between two equal letters or numbers: the hand goes about 3 cm down and up
const DIP_TIME = 0.4            // the dip takes this long, in the last and first 0.3 s of the two still hands
const DIP_OVERLAP = 0.3
const SAME_PLACE = 0.03         // metres; a letter that moves (J, Z) comes back by itself and needs no dip
export const ENTRY_FADE = 0.25  // from the idle pose into the first sign
export const REST_FADE = 0.3    // back to the idle pose
export const MIN_CORE = 0.4     // shortest part of a clip worth playing after trimming leads
export const LOOP_PAUSE = 0.6   // rest between repeats in loop mode

const BREATH_MS = 4000
const BREATH_FRAME_MS = 80      // about 12 drawn frames a second is enough for breathing

// A four-second breath raises the chest by at most four millimetres.
// Use wall time so changing sign speed never changes the resting rhythm.
export function restingChestLift(elapsedMs: number) {
  return 0.002 * (1 - Math.cos(2 * Math.PI * elapsedMs / BREATH_MS))
}

/**
 * When the resting avatar breathes. While `still` is on (sign recognition is
 * running) it finishes the breath it is in, so the chest never jumps, and then
 * draws nothing until recognition stops: the camera models get the GPU.
 */
export class RestingBreath {
  still = false
  private started: number | null = null
  private last = 0
  private nextFrame = 0

  /** Resting still has something to draw: breathing is allowed, or a breath is not finished yet. */
  get wanted() { return !this.still || this.started !== null }
  get active() { return this.started !== null }

  /** The chest lift to draw at `now`, or null between frames. The final frame of a breath is 0 (the rest pose). */
  step(now: number): number | null {
    if (this.started === null) {
      this.started = now
      this.last = 0
      this.nextFrame = now
    }
    const elapsed = now - this.started
    const finished = Math.floor(elapsed / BREATH_MS) > Math.floor(this.last / BREATH_MS)
    this.last = elapsed
    if (this.still && finished) {
      this.reset()
      return 0
    }
    if (now < this.nextFrame) return null
    this.nextFrame = now + BREATH_FRAME_MS
    return restingChestLift(elapsed)
  }

  /** A sign starts: the next rest begins a new breath. */
  reset() { this.started = null }
}

const NUMBERS: ReadonlySet<string> = new Set(['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN'])
/** Letters and numbers: spelled one after the other at one place, so two equal ones need a dip between them. */
const isSpelled = (label: string) => /^[A-Z]$/.test(label) || NUMBERS.has(label)

/** The change between two neighbours: its length, and how much of either sign it may overlap. */
function change(before: ClipMoment, after: ClipMoment, way: number) {
  if (before.label === after.label && isSpelled(after.label) && way < SAME_PLACE) {
    return { fade: DIP_TIME, overlap: DIP_OVERLAP, dip: LETTER_DIP }
  }
  const fade = Math.min(LONG_BLEND, Math.max(BLEND, BLEND + (way - NEAR) * PER_METRE))
  return { fade, overlap: Math.max(LONG_OVERLAP, 2 * BLEND - fade), dip: 0 }
}

export function planSequence(
  labels: readonly string[], clips: Readonly<Record<string, ClipTiming>>, way: HandWay = () => 0,
): { segments: Segment[]; missing: string[] } {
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
    const before = segments[k - 1]
    if (!before) {
      segments.push({ index, label, from, to, fade: Math.min(ENTRY_FADE, length / 2), tail: 0, wait: 0, eased: false, dip: 0 })
      return
    }
    const last = { label: before.label, time: before.to }
    const first = { label, time: from }
    const { fade, overlap, dip } = change(last, first, way(last, first))
    // A change never takes more than half of either sign.
    const tail = Math.min(overlap, (before.to - before.from) / 2)
    const head = Math.min(overlap, length / 2)
    if (fade > BLEND) segments.push({ index, label, from, to, fade, tail, wait: fade - head, eased: true, dip })
    else segments.push({ index, label, from, to, fade: Math.min(tail, head), tail: Math.min(tail, head), wait: 0, eased: false, dip })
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
 * over to the next one `next.tail` seconds before its end; the next one
 * waits `next.wait` seconds in its first pose before it goes on.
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
      const length = seg.wait + seg.to - seg.from
      const next = this.segments[this.k + 1]
      if (next) {
        const handoff = length - next.tail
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

/**
 * How much of each clip is in the drawn pose. One change at a time takes
 * whatever shows towards the next clip, so the shares always add up to 1 and
 * the avatar never jumps, also when a new sign cuts a change short.
 */
export class PoseMix<T> {
  private shares: Map<T, number>
  private running: { from: ReadonlyMap<T, number>; length: number; eased: boolean; dip: number; at: number } | null = null

  constructor(private readonly rest: T) {
    this.shares = new Map([[rest, 1]])
    this.target = rest
  }

  /** The clip that shows now, or that the running change leads to. */
  target: T
  get changing() { return this.running !== null }
  shows(clip: T) { return this.shares.has(clip) }

  start(target: T, length: number, { eased = false, dip = 0 }: { eased?: boolean; dip?: number } = {}) {
    this.running = { from: this.shares, length, eased, dip, at: 0 }
    this.target = target
    // The new clip belongs to the pose from now on, with nothing of it to see yet.
    if (!this.shares.has(target)) this.shares = new Map(this.shares).set(target, 0)
  }

  /** The shares `dt` clip seconds later. */
  update(dt: number): ReadonlyMap<T, number> {
    const run = this.running
    if (!run) return this.shares
    run.at += dt
    const p = run.length > 0 ? Math.min(1, run.at / run.length) : 1
    if (p >= 1) {
      this.running = null
      return this.shares = new Map([[this.target, 1]])
    }
    const done = run.eased ? p * p * (3 - 2 * p) : p
    const dip = run.dip * Math.sin(Math.PI * p) ** 2
    const next = new Map<T, number>()
    const add = (clip: T, share: number) => next.set(clip, (next.get(clip) ?? 0) + share)
    run.from.forEach((share, clip) => add(clip, share * (1 - done) * (1 - dip)))
    add(this.target, done * (1 - dip))
    if (dip > 0) add(this.rest, dip)
    return this.shares = next
  }
}
