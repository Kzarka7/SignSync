// Plan B6: a left-handed signer's signing, mirrored so the recognition models (trained on right-handed signers)
// read it as right-handed. x is flipped, and the left and right hands and pose points swap places.
import type { LandmarkFrameSample, LandmarkPoint, PoseLandmarkFrame } from '../../types/landmarks'
import { FEATURE_ORDER } from './normalize'

const flip = (point: LandmarkPoint): LandmarkPoint => ({ ...point, x: 1 - point.x })
const flipAll = (points: LandmarkPoint[] | null) => points && points.map(flip)

export function mirrorPose(pose: PoseLandmarkFrame | null): PoseLandmarkFrame | null {
  if (!pose) return null
  return {
    nose: flip(pose.nose),
    leftShoulder: flip(pose.rightShoulder), rightShoulder: flip(pose.leftShoulder),
    leftElbow: flip(pose.rightElbow), rightElbow: flip(pose.leftElbow),
    leftWrist: flip(pose.rightWrist), rightWrist: flip(pose.leftWrist),
    leftHip: flip(pose.rightHip), rightHip: flip(pose.leftHip),
  }
}

export function mirrorSample(sample: LandmarkFrameSample): LandmarkFrameSample {
  return { ...sample, leftHand: flipAll(sample.rightHand), rightHand: flipAll(sample.leftHand), pose: mirrorPose(sample.pose) }
}

// The same mirror on a feature vector (normalize.ts: shoulder-centred, shoulder-width-scaled). Flipping x in the image
// and swapping sides gives the same vector as mirrorSample() then toFeatureVector(): left and right swap places and
// every x changes sign (the shoulder width does not change). Used to replay exported frames as a left-handed signer.
const swapSide = (name: string) => name.replace(/left|right/g, side => (side === 'left' ? 'right' : 'left'))
  .replace(/Left|Right/g, side => (side === 'Left' ? 'Right' : 'Left'))
const MIRROR_SOURCE = FEATURE_ORDER.map(name => FEATURE_ORDER.indexOf(swapSide(name)))
const MIRROR_SIGN = FEATURE_ORDER.map(name => (name.endsWith('.x') ? -1 : 1))

export function mirrorFeatures(features: readonly number[]): number[] {
  return MIRROR_SOURCE.map((source, i) => {
    const value = features[source] ?? 0
    return value === 0 ? 0 : value * MIRROR_SIGN[i]
  })
}
