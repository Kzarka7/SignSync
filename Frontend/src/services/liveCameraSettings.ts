export type LandmarkMode = 'hands' | 'pose' | 'both'
import type { HandDelegatePreference } from './landmarks/visionRuntime'

// Live's camera settings taken from the Recognition Lab (owner 2026-12-16): the hand model processor and the
// landmark mode. The defaults match LIVE_RECOGNITION_CAMERA_OPTIONS. Recognition needs Hands + pose.
// mirror (owner 2026-12-16): shows the camera picture flipped like a mirror. Display only: landmarks and
// recognition use the unmirrored frames.
// maxDistance (owner 2026-12-17): people further away than this are ignored, so someone walking past behind
// the signer is not tracked. Measured from shoulder width in the picture, so the metres are approximate
// (a typical laptop webcam, about 65° wide).
// leftHanded (plan B6): recognition reads a left-handed signer's signing mirrored, as right-handed signing.
// The camera picture and overlay are unchanged.
export type MaxDistance = 'near' | 'normal' | 'far' | 'off'
export const MAX_DISTANCE_SHOULDER_WIDTH: Record<MaxDistance, number> = { near: .2, normal: .15, far: .1, off: 0 }
export type LiveCameraSettings = { handDelegate: HandDelegatePreference; landmarkMode: LandmarkMode; mirror: boolean; maxDistance: MaxDistance; leftHanded: boolean }
export const DEFAULT_LIVE_CAMERA_SETTINGS: LiveCameraSettings = { handDelegate: 'GPU', landmarkMode: 'both', mirror: false, maxDistance: 'normal', leftHanded: false }
const distances: readonly MaxDistance[] = ['near', 'normal', 'far', 'off']
const storageKey = 'signsync.liveCameraSettings'
const delegates: readonly HandDelegatePreference[] = ['GPU', 'CPU']
const modes: readonly LandmarkMode[] = ['both', 'hands', 'pose']
const listeners = new Set<() => void>()
let current: LiveCameraSettings | null = null

function valid(saved: Partial<LiveCameraSettings> | null | undefined): LiveCameraSettings {
  return {
    handDelegate: delegates.includes(saved?.handDelegate as HandDelegatePreference) ? saved!.handDelegate! : DEFAULT_LIVE_CAMERA_SETTINGS.handDelegate,
    landmarkMode: modes.includes(saved?.landmarkMode as LandmarkMode) ? saved!.landmarkMode! : DEFAULT_LIVE_CAMERA_SETTINGS.landmarkMode,
    mirror: typeof saved?.mirror === 'boolean' ? saved.mirror : DEFAULT_LIVE_CAMERA_SETTINGS.mirror,
    leftHanded: typeof saved?.leftHanded === "boolean" ? saved.leftHanded : DEFAULT_LIVE_CAMERA_SETTINGS.leftHanded,
    maxDistance: distances.includes(saved?.maxDistance as MaxDistance) ? saved!.maxDistance! : DEFAULT_LIVE_CAMERA_SETTINGS.maxDistance,
  }
}

export function getLiveCameraSettings(): LiveCameraSettings {
  if (current) return current
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(storageKey)
    current = valid(raw ? JSON.parse(raw) : null)
  } catch {
    current = { ...DEFAULT_LIVE_CAMERA_SETTINGS }
  }
  return current
}

export function updateLiveCameraSettings(partial: Partial<LiveCameraSettings>): LiveCameraSettings {
  current = valid({ ...getLiveCameraSettings(), ...partial })
  try { localStorage.setItem(storageKey, JSON.stringify(current)) } catch { /* kept for this tab only */ }
  listeners.forEach(listener => listener())
  return current
}

export function subscribeLiveCameraSettings(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
