// Plan C8: the camera loop's wrist-crop second look (useCameraFeed option wristCropSearch).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')
const { hookHarness } = require('./helpers/hookHarness.cjs')

const root = path.join(__dirname, '../src')
const THRESHOLDS = { minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 }

// Left arm raised (wrist above the shoulder-hip midline), right arm resting.
function raisedPose() {
  const points = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .1 }))
  points[11] = { x: .6, y: .4, z: 0, visibility: .99 }
  points[12] = { x: .4, y: .4, z: 0, visibility: .99 }
  points[13] = { x: .64, y: .62, z: 0, visibility: .9 }
  points[15] = { x: .62, y: .45, z: 0, visibility: .9 }
  points[16] = { x: .38, y: .95, z: 0, visibility: .9 }
  return points
}

function cameraHarness(options, cropFinds = true) {
  let nextFrame, now = 1000
  const loaded = [], crops = [], samples = []
  const track = { stop() {}, getSettings: () => ({}) }
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] }
  const handModel = async (_fileset, report, _delegate, _thresholds, numHands = 2, mode = 'VIDEO') => {
    loaded.push(`${numHands}:${mode}`)
    report('GPU')
    return {
      detectForVideo: () => ({ landmarks: [], worldLandmarks: [], handedness: [] }),
      detect() {
        crops.push(1)
        return cropFinds
          ? { landmarks: [Array(21).fill({ x: .5, y: .5, z: 0 })], worldLandmarks: [[]], handedness: [[{ categoryName: 'Left', score: .9 }]] }
          : { landmarks: [], worldLandmarks: [], handedness: [] }
      },
      close() {},
    }
  }
  const harness = hookHarness(path.join(root, 'hooks/useCameraFeed.ts'), 'useCameraFeed', name => {
    if (name === '@mediapipe/tasks-vision') return { FilesetResolver: { forVisionTasks: async () => ({}) } }
    if (name.endsWith('/visionRuntime')) return { HAND_LANDMARKER_THRESHOLDS: THRESHOLDS,
      createHandLandmarker: handModel,
      createPoseLandmarker: async () => ({ detectForVideo: () => ({ landmarks: [raisedPose()] }), close() {} }),
      buildFrameSample: (_time, hands, pose) => ({ hands, pose }),
    }
    if (name.endsWith('/handCapacity')) return load(path.join(root, 'services/landmarks/handCapacity.ts'))
    if (name.endsWith('/wristCrop')) return load(path.join(root, 'services/landmarks/wristCrop.ts'))
    return load(path.resolve(root, 'hooks', name + '.ts'))
  }, () => [{ landmarkMode: 'both', onFrame: sample => samples.push(sample), ...options }], {
    navigator: { mediaDevices: { getUserMedia: async () => stream } },
    document: { hidden: false, createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: (_x, _y, w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4).fill(128) }) }) }) },
    performance: { now: () => ++now },
    requestAnimationFrame: () => 1,
  })
  harness.render().videoRef.current = {
    videoWidth: 1280, videoHeight: 720, readyState: 2, play: async () => {},
    requestVideoFrameCallback(callback) { nextFrame = callback; return 1 },
    cancelVideoFrameCallback() { nextFrame = null },
  }
  return {
    harness, loaded, crops, samples,
    async start() {
      harness.render().toggleCamera()
      harness.render()
      await new Promise(resolve => setImmediate(resolve))
    },
    frames(n) { for (let i = 0; i < n; i++) nextFrame(now, { presentedFrames: i, mediaTime: now }) },
  }
}

const handCounts = samples => samples.map(sample => sample.hands?.landmarks.length ?? 0)

test('a raised arm the detector misses gets a crop near its wrist, and the hand found there is used', async () => {
  const camera = cameraHarness({ wristCropSearch: true })
  await camera.start()
  assert.deepEqual(camera.loaded, ['2:VIDEO', '1:IMAGE'])
  camera.frames(5)
  // Frame 1 has no pose yet; frames 2-3 count misses; the crop runs on frame 3 and then every other frame.
  assert.deepEqual(handCounts(camera.samples), [0, 0, 1, 0, 1])
  assert.equal(camera.crops.length, 2)
  const hand = camera.samples[2].hands.landmarks[0]
  assert.ok(Math.abs(hand[0].x - .62) < .05 && hand[0].y < .45, 'mapped back next to the raised wrist')
  const info = camera.harness.render().getProfile?.()
  if (info?.wristCrop) assert.deepEqual([info.wristCrop.runs, info.wristCrop.found], [2, 2])
  camera.harness.unmount()
})

test('a crop that finds nothing leaves the frame as it was', async () => {
  const camera = cameraHarness({ wristCropSearch: true }, false)
  await camera.start()
  camera.frames(5)
  assert.deepEqual(handCounts(camera.samples), [0, 0, 0, 0, 0])
  assert.equal(camera.crops.length, 2)
  camera.harness.unmount()
})

test('off by default: no crop model, no crops', async () => {
  const camera = cameraHarness({})
  await camera.start()
  assert.deepEqual(camera.loaded, ['2:VIDEO'])
  camera.frames(5)
  assert.equal(camera.crops.length, 0)
  camera.harness.unmount()
})
