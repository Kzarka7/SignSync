// Plan C8 (Lab option): a second look for a hand near the pose wrist.
//
// The 12-06 to 12-15 exports showed that most slow hand entries (150 ms or more after the arm rose) happened with
// the full two-hand palm search running on every frame: the palm detector missed a hand that was partly in view,
// blurred or small in the 640 px detection input. When the pose shows a raised arm with no hand near its wrist for a
// few frames, this crops the full-size camera frame around that wrist, where the hand is several times larger, and
// runs the hand model on the crop alone. A hand found there joins the frame's detections and goes through the usual
// side assignment.
//
// Coordinates: pose and hand landmarks are normalized to the image (x by width, y by height). Distances use
// aspect-corrected units (x times width / height), the same as videoHandAssignment.ts.
import type { LandmarkPoint } from '../../types/landmarks'

export const WRIST_CROP_SETTINGS = {
  // Frames in a row a raised arm must have no hand near its wrist before the crop runs.
  missFrames: 2,
  // At most one crop every this many frames (cost cap: it adds one hand-model run).
  everyFrames: 2,
  // Raised: the wrist is above this share of the way from the shoulders down to the hips (as reportHandLag.cjs).
  raisedFraction: .45,
  // Hip line when the hips are not visible, in shoulder widths below the shoulders.
  fallbackHipWidths: 2.3,
  minWristVisibility: .3,
  minShoulderVisibility: .5,
  // A detected hand within this many shoulder widths of the pose wrist counts as that arm's hand.
  nearWidths: .6,
  // Crop side and its shift from the wrist toward the fingers (along the forearm), in shoulder widths.
  cropWidths: 1.6,
  reachWidths: .35,
  minCropPx: 96,
  // The crop is scaled to this square before the hand model sees it.
  inputPx: 256,
} as const

export type WristCropSettings = typeof WRIST_CROP_SETTINGS

export interface CropRect { x: number; y: number; width: number; height: number }
export interface WristCropPlan {
  // 0 = the person's left arm (pose landmarks 11/13/15), 1 = right (12/14/16).
  side: 0 | 1
  rect: CropRect
  wrist: { x: number; y: number }
  // Shoulder width in aspect-corrected units, for the acceptance check.
  shoulderWidth: number
}

const SHOULDER = [11, 12] as const, ELBOW = [13, 14] as const, WRIST = [15, 16] as const, HIP = [23, 24] as const

const usable = (point: LandmarkPoint | undefined, visibility: number): point is LandmarkPoint =>
  !!point && Number.isFinite(point.x) && Number.isFinite(point.y) && (point.visibility ?? 1) >= visibility

export function createWristCropPlanner(settings: WristCropSettings = WRIST_CROP_SETTINGS) {
  const misses = [0, 0]
  let sinceRun = Infinity
  let lastSide: 0 | 1 = 1

  function reset() {
    misses[0] = misses[1] = 0
    sinceRun = Infinity
  }

  return {
    reset,
    // Call once per frame with that frame's pose (may be cached) and the wrists (landmark 0) of the hands the main
    // detector found. Returns the crop to run on this frame, or null.
    plan(pose: LandmarkPoint[] | null | undefined, handWrists: { x: number; y: number }[], aspect: number,
      sourceWidth: number, sourceHeight: number): WristCropPlan | null {
      sinceRun++
      const shoulders = SHOULDER.map(i => pose?.[i])
      if (!pose || !shoulders.every(point => usable(point, settings.minShoulderVisibility))) { reset(); return null }
      const [ls, rs] = shoulders as LandmarkPoint[]
      const width = Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y)
      if (!(width > 0)) { reset(); return null }
      const shoulderY = (ls.y + rs.y) / 2
      const hips = HIP.map(i => pose[i])
      const hipY = hips.every(point => usable(point, settings.minWristVisibility))
        ? (hips[0]!.y + hips[1]!.y) / 2 : shoulderY + settings.fallbackHipWidths * width
      const raisedLine = shoulderY + settings.raisedFraction * (hipY - shoulderY)

      const candidates: (0 | 1)[] = []
      for (const side of [0, 1] as const) {
        const wrist = pose[WRIST[side]]
        const inView = usable(wrist, settings.minWristVisibility) && wrist.x > -.02 && wrist.x < 1.02 && wrist.y > -.02 && wrist.y < 1.02
        const raised = inView && wrist.y < raisedLine
        const covered = raised && handWrists.some(hand =>
          Math.hypot((hand.x - wrist!.x) * aspect, hand.y - wrist!.y) <= settings.nearWidths * width)
        misses[side] = raised && !covered ? misses[side] + 1 : 0
        if (misses[side] >= settings.missFrames) candidates.push(side)
      }
      if (!candidates.length || sinceRun < settings.everyFrames) return null
      // Both arms waiting: take turns.
      const side = candidates.length === 2 ? (lastSide === 0 ? 1 : 0) : candidates[0]
      lastSide = side
      sinceRun = 0

      const wrist = pose[WRIST[side]]!
      const elbow = pose[ELBOW[side]]
      let dx = 0, dy = 0
      if (usable(elbow, settings.minWristVisibility)) {
        const ex = (wrist.x - elbow.x) * aspect, ey = wrist.y - elbow.y
        const length = Math.hypot(ex, ey)
        if (length > 0) { dx = ex / length; dy = ey / length }
      }
      // Centre in pixels; aspect-corrected units times the source height are pixels on both axes.
      const centerX = wrist.x * sourceWidth + dx * settings.reachWidths * width * sourceHeight
      const centerY = wrist.y * sourceHeight + dy * settings.reachWidths * width * sourceHeight
      const size = Math.min(sourceWidth, sourceHeight, Math.max(settings.minCropPx, settings.cropWidths * width * sourceHeight))
      const x = Math.min(sourceWidth - size, Math.max(0, centerX - size / 2))
      const y = Math.min(sourceHeight - size, Math.max(0, centerY - size / 2))
      return { side, rect: { x, y, width: size, height: size }, wrist: { x: wrist.x, y: wrist.y }, shoulderWidth: width }
    },
  }
}

// Landmarks found in the crop, back in full-frame normalized coordinates. z keeps MediaPipe's scale (relative to
// the image width), so it shrinks with the crop.
export function mapCropLandmarks<T extends LandmarkPoint>(points: T[], rect: CropRect, sourceWidth: number, sourceHeight: number): T[] {
  return points.map(point => ({
    ...point,
    x: (rect.x + point.x * rect.width) / sourceWidth,
    y: (rect.y + point.y * rect.height) / sourceHeight,
    z: point.z * rect.width / sourceWidth,
  }))
}

// Keep a crop hand only if its wrist is near the pose wrist that asked for it (no stray hand from the crop's edges).
export function acceptCropHand(mapped: LandmarkPoint[], plan: WristCropPlan, aspect: number,
  settings: WristCropSettings = WRIST_CROP_SETTINGS): boolean {
  const wrist = mapped[0]
  if (mapped.length !== 21 || !wrist) return false
  return Math.hypot((wrist.x - plan.wrist.x) * aspect, wrist.y - plan.wrist.y) <= settings.nearWidths * plan.shoulderWidth
}
