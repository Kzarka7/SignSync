import type { FeatureFrame } from './continuousRecognition'
import { MOTION_LETTER_END_SHAPES } from './fingerspellingTemplates'

// Fingerspelling (A-Z, recipe-E alphabet model: written for v2, now v3 'lab-alphabet-motion-e-v3' in the Lab and Live
// Conversation), owner trace 2026-12-06:
// - Letters change handshape in place. The generic sign rules wait for wrist travel before the next sign, so the
//   next letter was only read after the hand was shaken (U -> V -> W waited 2-4 s). Here the segment stays open while
//   the hand is in view and every window is the last windowMs of frames; a new letter is accepted as soon as it is
//   confirmed, and only an unchanged letter waits for a visible change (handshape or wrist), so double letters work.
// - J and Z are the only moving letters, so movement between two letters read as J/Z. A J or Z is accepted only when
//   the window ends in that letter's end handshape (templates from the 60 J / 60 Z training clips; training clips are
//   within .19 (J) and .24 (Z) at p95; the false J/Z in the trace ended .27-.69 away, the real ones .06-.17).
// - No steadiness gate for static letters: in the trace, webcam jitter on real holds (wrist/handshape p90 .11)
//   overlapped windows between letters (p90 .08-.09), so steadyEnd() is kept for diagnostics only.
export const FINGERSPELLING_SETTINGS = {
  windowMs: 1500, minFrames: 8, minDurationMs: 400,
  // At least 3 agreeing windows over 300 ms: with 2 / 200 ms a passing handshape between K and L was accepted (H).
  confirmationMs: 300, confirmationWindows: 3, confirmationHistory: 5,
  steadyMs: 250, steadyTravel: .035,
  motionLetterEndMax: .25,
} as const
export const MOTION_LETTERS: ReadonlySet<string> = new Set(['J', 'Z'])

const present = (f: FeatureFrame, s: number) => f.features[s ? 100 : 36] === 1
const point = (f: FeatureFrame, s: number, joint: number) => {
  const o = (s ? 101 : 37) + joint * 3
  return [f.features[o], f.features[o + 1], f.features[o + 2]]
}
const distance3 = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

function signingSide(frames: readonly FeatureFrame[]) {
  let left = 0, right = 0
  for (const f of frames) { if (present(f, 0)) left++; if (present(f, 1)) right++ }
  return right >= left ? 1 : 0
}

// Rotation- and scale-invariant handshape: pairwise 3D joint distances divided by palm length.
export function handshapeDescriptor(frame: FeatureFrame, side: number): number[] {
  const joints = Array.from({ length: 21 }, (_, j) => point(frame, side, j))
  const palm = distance3(joints[0], joints[9]) || 1e-6
  const out: number[] = []
  for (let i = 0; i < 21; i++) for (let j = i + 1; j < 21; j++) out.push(distance3(joints[i], joints[j]) / palm)
  return out
}

export function endShapeDistance(frames: readonly FeatureFrame[], letter: 'J' | 'Z'): number | null {
  const side = signingSide(frames)
  const used = frames.filter(f => f.valid && present(f, side))
  if (used.length < 6) return null
  const tail = used.slice(-Math.max(2, Math.floor(used.length / 5))).map(f => handshapeDescriptor(f, side))
  const template = MOTION_LETTER_END_SHAPES[letter]
  let total = 0
  for (let i = 0; i < template.length; i++) total += Math.abs(tail.reduce((sum, d) => sum + d[i], 0) / tail.length - template[i])
  return total / template.length
}

function handshapeTravel(a: FeatureFrame, b: FeatureFrame, s: number) {
  const start = s ? 101 : 37
  const dx = b.features[start] - a.features[start], dy = b.features[start + 1] - a.features[start + 1]
  let total = 0
  for (let joint = 1; joint < 21; joint++) {
    const i = start + joint * 3
    total += Math.hypot(b.features[i] - a.features[i] - dx, b.features[i + 1] - a.features[i + 1] - dy)
  }
  return total / 21
}

// The signing hand held still (wrist and handshape) over the last steadyMs of the window.
export function steadyEnd(frames: readonly FeatureFrame[]): boolean {
  const last = frames[frames.length - 1]
  if (!last) return false
  const side = signingSide(frames)
  const recent = frames.filter(f => f.timestamp >= last.timestamp - FINGERSPELLING_SETTINGS.steadyMs)
  if (recent.length < 3 || last.timestamp - recent[0].timestamp < FINGERSPELLING_SETTINGS.steadyMs * .8) return false
  if (!recent.every(f => f.valid && present(f, side))) return false
  return recent.every(f => Math.hypot(f.features[side ? 101 : 37] - last.features[side ? 101 : 37],
    f.features[side ? 102 : 38] - last.features[side ? 102 : 38]) <= FINGERSPELLING_SETTINGS.steadyTravel
    && handshapeTravel(f, last, side) <= FINGERSPELLING_SETTINGS.steadyTravel)
}

// Why a confident letter on this window must not be accepted, or null.
export function fingerspellingBlock(frames: readonly FeatureFrame[], label: string): string | null {
  if (MOTION_LETTERS.has(label)) {
    const d = endShapeDistance(frames, label as 'J' | 'Z')
    return d === null || d > FINGERSPELLING_SETTINGS.motionLetterEndMax ? 'motion_letter_end_shape_mismatch' : null
  }
  return null
}

// The last windowMs of frames, starting no earlier than `fromMs` when given.
export function recentLetterFrames(frames: readonly FeatureFrame[], fromMs: number | null): FeatureFrame[] {
  const end = frames[frames.length - 1]?.timestamp ?? 0
  const start = Math.max(end - FINGERSPELLING_SETTINGS.windowMs, fromMs ?? -Infinity)
  return frames.filter(f => f.timestamp >= start)
}
