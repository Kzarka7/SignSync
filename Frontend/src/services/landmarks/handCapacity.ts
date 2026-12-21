// Chooses which hand landmarker runs on each live frame.
//
// A two-hand MediaPipe landmarker re-runs its full-frame palm detector on
// every frame while it tracks fewer than two hands, looking for the missing
// one. When only one hand is in view that search costs a few FPS on
// integrated graphics. A one-hand landmarker that tracks its hand skips the
// palm detector entirely.
//
// The two-hand model stays the primary tracker. After it reports exactly one
// hand for ENTER_AFTER frames in a row, the one-hand model takes over, but
// the two-hand model still runs every SEARCH_EVERY frames so a second hand is
// picked up within a few frames. Finding two hands, or losing the tracked
// hand, returns to the two-hand model immediately.
// A single missed frame can resume the one-hand path if the full tracker
// immediately confirms the same hand. A successful full probe is needed
// before allowing another quick recovery.

import type { HandLandmarkerResult } from '@mediapipe/tasks-vision'

export type HandCapacity = 1 | 2

export const HAND_CAPACITY_ENTER_AFTER = 3
export const HAND_CAPACITY_SEARCH_EVERY = 3

const RECOVERY_MAX_GAP_MS = 150
const RECOVERY_MIN_HANDEDNESS = 0.8
const RECOVERY_EDGE_MARGIN = 0.03
const RECOVERY_MAX_WRIST_PALMS = 0.5

type RecoveryHand = {
  side: 'Left' | 'Right'
  x: number
  y: number
  palmSize: number
  atMs: number
}

// Use raw detections from the model that just ran. Overlay holds and assigned
// hand slots may outlive the detection and cannot confirm recovery.
export function readRecoveryHand(result: HandLandmarkerResult, aspectRatio: number, atMs: number): RecoveryHand | undefined {
  const hand = result.landmarks[0]
  const wrist = hand?.[0], middle = hand?.[9]
  const category = result.handedness?.[0]?.[0] ?? result.handednesses?.[0]?.[0]
  const side = category?.categoryName
  if (!wrist || !middle || !category || (side !== 'Left' && side !== 'Right') || !(category.score >= RECOVERY_MIN_HANDEDNESS)) return
  if (hand.some(({ x, y }) => !(x > RECOVERY_EDGE_MARGIN && x < 1 - RECOVERY_EDGE_MARGIN
    && y > RECOVERY_EDGE_MARGIN && y < 1 - RECOVERY_EDGE_MARGIN))) return
  const x = wrist.x * aspectRatio
  const palmSize = Math.hypot(x - middle.x * aspectRatio, wrist.y - middle.y)
  if (!(palmSize > 0) || !Number.isFinite(palmSize)) return
  return { side, x, y: wrist.y, palmSize, atMs }
}

function matchesRecoveryHand(previous?: RecoveryHand, current?: RecoveryHand) {
  if (!previous || !current || previous.side !== current.side) return false
  const gap = current.atMs - previous.atMs
  return gap > 0 && gap <= RECOVERY_MAX_GAP_MS
    && Math.hypot(current.x - previous.x, current.y - previous.y) <= RECOVERY_MAX_WRIST_PALMS * Math.min(previous.palmSize, current.palmSize)
}

export function createHandCapacityController({
  enterAfter = HAND_CAPACITY_ENTER_AFTER,
  searchEvery = HAND_CAPACITY_SEARCH_EVERY,
} = {}) {
  let single = false
  let oneHandStreak = 0
  let sinceSearch = 0
  let recoveryAllowed = false
  let lastHand: RecoveryHand | undefined
  let recoveryHand: RecoveryHand | undefined

  function reset() {
    single = false
    oneHandStreak = 0
    sinceSearch = 0
    recoveryAllowed = false
    lastHand = recoveryHand = undefined
  }

  return {
    // Capacity of the model to run on the next frame.
    next(): HandCapacity {
      if (!single) return 2
      sinceSearch++
      if (sinceSearch >= searchEvery) {
        sinceSearch = 0
        return 2
      }
      return 1
    },
    // Returns true when a full-tracker retry confirmed a quick recovery.
    observe(capacity: HandCapacity, handCount: number, hand?: RecoveryHand) {
      if (handCount === 0) {
        const lost = single && recoveryAllowed ? lastHand : undefined
        reset()
        recoveryHand = lost
        return
      }
      if (capacity === 1) {
        lastHand = handCount === 1 ? hand : undefined
        return
      }
      if (handCount !== 1) {
        reset()
        return
      }
      const recovered = matchesRecoveryHand(recoveryHand, hand)
      recoveryHand = undefined
      lastHand = hand
      if (recovered) {
        single = true
        sinceSearch = 0
        // Leave recovery disarmed until a regular two-hand probe succeeds.
        return true
      }
      if (single) {
        recoveryAllowed = true
      } else if (++oneHandStreak >= enterAfter) {
        single = true
        sinceSearch = 0
        recoveryAllowed = true
      }
    },
    reset,
    isSingle: () => single,
  }
}
