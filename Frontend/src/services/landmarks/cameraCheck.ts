import type { LandmarkFrameSample, LandmarkPoint } from '../../types/landmarks'

// Five-second camera check before a session: framing, hands, light and
// distance, measured from the same landmarks Live uses. Advice only - a
// warning never blocks starting.

export const CAMERA_CHECK_MS = 5000
export const CAMERA_CHECK_VERSION = 'camera-check-v1'

export const THRESHOLDS = {
  shoulderVisibility: 0.5,
  framingFraction: 0.8, // shoulders found in at least 80% of frames
  bothHandsFraction: 0.1, // both hands seen in at least 10% of frames ("raise both hands")
  anyHandFraction: 0.3,
  lightWarningFraction: 0.3, // low-light warning in more than 30% of samples fails
  minShoulderWidth: 0.25, // fraction of image width
  maxShoulderWidth: 0.6,
  centerMin: 0.3,
  centerMax: 0.7,
  minFrames: 20,
} as const

export type CheckState = 'ok' | 'warning'
export type CheckKey = 'framing' | 'hands' | 'light' | 'distance'

export interface CheckItem {
  key: CheckKey
  state: CheckState
  advice: string
}

export interface CameraCheckResult {
  version: typeof CAMERA_CHECK_VERSION
  checkedAt: string
  frames: number
  items: CheckItem[]
  ok: boolean
}

const visible = (point: LandmarkPoint | undefined) => !!point && (point.visibility ?? 1) >= THRESHOLDS.shoulderVisibility
const median = (values: number[]) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

// `lightWarnings` / `lightSamples`: how often the camera feed reported low light during the check.
export function evaluateCameraCheck(samples: readonly LandmarkFrameSample[], lightWarnings: number, lightSamples: number,
  checkedAt = new Date().toISOString()): CameraCheckResult {
  const frames = samples.length
  const items: CheckItem[] = []

  if (frames < THRESHOLDS.minFrames) {
    const advice = 'Too few camera frames were received. Close other apps using the camera and check again.'
    for (const key of ['framing', 'hands', 'light', 'distance'] as const) items.push({ key, state: 'warning', advice })
    return { version: CAMERA_CHECK_VERSION, checkedAt, frames, items, ok: false }
  }

  const framed = samples.filter(s => s.pose && visible(s.pose.leftShoulder) && visible(s.pose.rightShoulder))
  const framingOk = framed.length / frames >= THRESHOLDS.framingFraction
  items.push({ key: 'framing', state: framingOk ? 'ok' : 'warning',
    advice: framingOk ? 'Head and both shoulders are in view.' : 'Sit so your head and both shoulders stay in the picture.' })

  const both = samples.filter(s => s.leftHand && s.rightHand).length / frames
  const any = samples.filter(s => s.leftHand || s.rightHand).length / frames
  const handsOk = both >= THRESHOLDS.bothHandsFraction
  items.push({ key: 'hands', state: handsOk ? 'ok' : 'warning',
    advice: handsOk ? 'Both hands were tracked.'
      : any >= THRESHOLDS.anyHandFraction ? 'Only one hand was tracked. Raise both hands to chest height, in front of you.'
      : 'Hands were not tracked. Raise both hands to chest height and keep them in the picture.' })

  const lightOk = lightSamples === 0 || lightWarnings / lightSamples <= THRESHOLDS.lightWarningFraction
  items.push({ key: 'light', state: lightOk ? 'ok' : 'warning',
    advice: lightOk ? 'Lighting is good.' : 'It is too dark. Face a window or lamp; avoid a bright light behind you.' })

  const widths = framed.map(s => Math.abs(s.pose!.leftShoulder.x - s.pose!.rightShoulder.x))
  const centers = framed.map(s => (s.pose!.leftShoulder.x + s.pose!.rightShoulder.x) / 2)
  const width = median(widths), center = median(centers)
  let distance: CheckItem
  if (width === null || center === null) distance = { key: 'distance', state: 'warning', advice: 'Could not measure distance: shoulders were not found.' }
  else if (width < THRESHOLDS.minShoulderWidth) distance = { key: 'distance', state: 'warning', advice: 'You are too far away. Move closer to the camera.' }
  else if (width > THRESHOLDS.maxShoulderWidth) distance = { key: 'distance', state: 'warning', advice: 'You are too close. Move back so your hands fit in the picture when signing.' }
  else if (center < THRESHOLDS.centerMin || center > THRESHOLDS.centerMax) distance = { key: 'distance', state: 'warning', advice: 'Move to the middle of the picture.' }
  else distance = { key: 'distance', state: 'ok', advice: 'Good distance from the camera.' }
  items.push(distance)

  return { version: CAMERA_CHECK_VERSION, checkedAt, frames, items, ok: items.every(item => item.state === 'ok') }
}
