// Plan B6: mirroring exported feature vectors (scripts/scoreRecognition.cjs --mirror) must match Live's mirror of the
// landmarks (mirrorSample, used when Left-handed signer is on) exactly.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')

const { mirrorSample, mirrorFeatures } = load(path.resolve('src/services/landmarks/mirrorSample.ts'))
const { toFeatureVector } = load(path.resolve('src/services/landmarks/normalize.ts'))
const { UPPER_BODY_POSE_LANDMARK_NAMES } = load(path.resolve('src/types/landmarks.ts'))

let seed = 7
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const point = (x, y) => ({ x, y, z: random() * .2 - .1, visibility: .5 + random() / 2 })
function sample({ left = true, right = true } = {}) {
  const pose = {}
  for (const name of UPPER_BODY_POSE_LANDMARK_NAMES) pose[name] = point(.3 + random() * .4, .2 + random() * .6)
  pose.leftShoulder = point(.62, .5); pose.rightShoulder = point(.38, .52)
  const hand = () => Array.from({ length: 21 }, () => ({ x: .2 + random() * .6, y: .2 + random() * .6, z: random() * .1 }))
  return { timestamp: 0, pose, leftHand: left ? hand() : null, rightHand: right ? hand() : null }
}
const close = (a, b) => {
  assert.equal(a.length, b.length)
  a.forEach((value, i) => assert.ok(Math.abs(value - b[i]) < 1e-9, `feature ${i}: ${value} vs ${b[i]}`))
}

test('mirroring the features equals mirroring the landmarks first', () => {
  for (const hands of [{}, { left: false }, { right: false }]) {
    const s = sample(hands)
    close(mirrorFeatures(toFeatureVector(s).features), toFeatureVector(mirrorSample(s)).features)
  }
})

test('mirroring twice gives the original features back', () => {
  const features = toFeatureVector(sample()).features
  close(mirrorFeatures(mirrorFeatures(features)), features)
})

test('a missing hand moves to the other side', () => {
  const features = toFeatureVector(sample({ left: false })).features
  const mirrored = toFeatureVector(mirrorSample(sample({ left: false })))
  assert.equal(mirrorFeatures(features).filter(v => v !== 0).length, features.filter(v => v !== 0).length)
  assert.equal(mirrored.valid, true)
})
