import type { LandmarkPoint } from '../../types/landmarks'

// Smooth pose overlay (owner 2026-12-17). Pose runs on every 4th frame (PAIRED_POSE_STRIDE) to keep the frame rate;
// the hands run on every frame. Between pose detections the drawn arms used to jump in steps while the hands moved
// smoothly. Here the drawn wrists follow the hand model's wrists, and each elbow moves half as far, so the arm moves
// with the hand at no detection cost.
//
// DISPLAY ONLY. Recognition keeps the strided pose it was trained on (the Dataset Collector uses the same schedule),
// so the model input is unchanged.

const POSE_WRIST = { left: 15, right: 16 } as const
const POSE_ELBOW = { left: 13, right: 14 } as const
// How far the hand wrist may be from the cached pose wrist (in shoulder-relative frame units, x scaled by aspect)
// before it is treated as a different hand or a wrong assignment, and the arm is left where pose put it.
const MAX_FOLLOW_DISTANCE = 0.3
const ELBOW_SHARE = 0.5

export function followHandsForOverlay(
  pose: LandmarkPoint[] | undefined,
  hands: { leftHand: LandmarkPoint[] | null; rightHand: LandmarkPoint[] | null },
  aspect: number,
): LandmarkPoint[] | undefined {
  if (!pose?.length) return pose
  let moved: LandmarkPoint[] | null = null
  for (const side of ['left', 'right'] as const) {
    const handWrist = (side === 'left' ? hands.leftHand : hands.rightHand)?.[0]
    const wrist = pose[POSE_WRIST[side]]
    if (!handWrist || !wrist || !Number.isFinite(handWrist.x) || !Number.isFinite(handWrist.y)) continue
    const dx = handWrist.x - wrist.x, dy = handWrist.y - wrist.y
    if (Math.hypot(dx * aspect, dy) > MAX_FOLLOW_DISTANCE) continue
    moved ??= pose.slice()
    moved[POSE_WRIST[side]] = { ...wrist, x: handWrist.x, y: handWrist.y }
    const elbow = pose[POSE_ELBOW[side]]
    if (elbow) moved[POSE_ELBOW[side]] = { ...elbow, x: elbow.x + dx * ELBOW_SHARE, y: elbow.y + dy * ELBOW_SHARE }
  }
  return moved ?? pose
}
