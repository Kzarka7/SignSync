import type { PoseLandmarks } from './visionRuntime'

// MediaPipe pose indexes (UPPER_BODY_POSE_INDEX); kept here so this check loads without MediaPipe.
const LEFT_SHOULDER = 11, RIGHT_SHOULDER = 12

// Shoulder span as a share of the frame width; a smaller span means the person is further away.
// Without two visible shoulders there is nothing to measure, so the frame is kept.
export function isPersonTooFar(pose: PoseLandmarks | null, aspectRatio: number, minShoulderWidth: number) {
  if (!minShoulderWidth || !pose?.landmarks.length) return false
  const body = pose.landmarks[0]
  const l = body[LEFT_SHOULDER], r = body[RIGHT_SHOULDER]
  if (!l || !r || (l.visibility ?? 1) < .5 || (r.visibility ?? 1) < .5) return false
  return Math.hypot(l.x - r.x, (l.y - r.y) / (aspectRatio || 1)) < minShoulderWidth
}
