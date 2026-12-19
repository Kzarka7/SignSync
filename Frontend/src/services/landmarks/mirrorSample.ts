// Plan B6: a left-handed signer's signing, mirrored so the recognition models (trained on right-handed signers)
// read it as right-handed. x is flipped, and the left and right hands and pose points swap places.
import type { LandmarkFrameSample, LandmarkPoint, PoseLandmarkFrame } from '../../types/landmarks'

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
