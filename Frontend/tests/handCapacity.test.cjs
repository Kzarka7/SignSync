const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')
const { hookHarness } = require('./helpers/hookHarness.cjs')

const root = path.join(__dirname, '../src')
const { createHandCapacityController, readRecoveryHand } = load(path.join(root, 'services/landmarks/handCapacity.ts'))
const THRESHOLDS = { minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 }

function drive(controller, counts) {
  const ran = []
  for (const count of counts) {
    const capacity = controller.next()
    ran.push(capacity)
    controller.observe(capacity, typeof count === 'function' ? count(capacity) : count)
  }
  return ran
}

test('one-hand model takes over after three single-hand frames and searches every third frame', () => {
  const controller = createHandCapacityController()
  assert.deepEqual(drive(controller, [1, 1, 1, 1, 1, 1, 1, 1, 1]), [2, 2, 2, 1, 1, 2, 1, 1, 2])
  assert.equal(controller.isSingle(), true)
})

test('a second hand found on a search frame, or a lost hand, returns to the two-hand model at once', () => {
  const controller = createHandCapacityController()
  drive(controller, [1, 1, 1])
  // Search frame (third after entering) sees two hands.
  assert.deepEqual(drive(controller, [1, 1, 2, 2]), [1, 1, 2, 2])
  assert.equal(controller.isSingle(), false)
  drive(controller, [1, 1, 1])
  assert.deepEqual(drive(controller, [0, 1]), [1, 2])
  assert.equal(controller.isSingle(), false)
})

test('no hands or two hands never enter one-hand mode, and the streak must be consecutive', () => {
  const controller = createHandCapacityController()
  assert.deepEqual(drive(controller, [0, 0, 2, 2, 1, 1, 0, 1, 1, 2]), [2, 2, 2, 2, 2, 2, 2, 2, 2, 2])
  assert.equal(controller.isSingle(), false)
})

function palm({ x = .45, y = .4, side = 'Left', score = .99 } = {}) {
  const points = Array.from({ length: 21 }, () => ({ x, y, z: 0 }))
  points[9].y += .1
  return { landmarks: [points], handedness: [[{ categoryName: side, score }]] }
}

function recoverySequence() {
  const controller = createHandCapacityController()
  let atMs = 0
  function frame(count = 1, options = {}, gapMs = 50) {
    atMs += gapMs
    const capacity = controller.next()
    const hand = count === 1 ? readRecoveryHand(palm(options), 16 / 9, atMs) : undefined
    const recovered = controller.observe(capacity, count, hand) === true
    return { capacity, recovered }
  }
  for (let index = 0; index < 4; index++) frame()
  return { controller, frame }
}

test('a single miss runs the full tracker next and resumes after the same hand is confirmed', () => {
  const { controller, frame } = recoverySequence()
  assert.equal(frame(0).capacity, 1)
  assert.equal(controller.isSingle(), false)
  assert.deepEqual(frame(1, { x: .46 }), { capacity: 2, recovered: true })
  assert.deepEqual([frame().capacity, frame().capacity, frame().capacity], [1, 1, 2], 'the next full probe is still due on the third frame')
})

test('a second hand or a further miss on the recovery frame keeps the full tracker', () => {
  for (const count of [0, 2]) {
    const { frame } = recoverySequence()
    frame(0)
    assert.deepEqual(frame(count), { capacity: 2, recovered: false })
    assert.deepEqual([frame().capacity, frame().capacity, frame().capacity, frame().capacity], [2, 2, 2, 1])
  }
})

test('an ambiguous, different, displaced, or stale hand needs normal confirmation', () => {
  for (const [options, gapMs] of [
    [{ score: .6 }, 50], [{ side: 'Right' }, 50], [{ x: .52 }, 50], [{ x: .02 }, 50], [{}, 120],
  ]) {
    const { controller, frame } = recoverySequence()
    frame(0)
    assert.deepEqual(frame(1, options, gapMs), { capacity: 2, recovered: false })
    assert.equal(controller.isSingle(), false)
    assert.deepEqual([frame().capacity, frame().capacity, frame().capacity], [2, 2, 1])
  }
})

test('a second quick miss requires normal confirmation until a regular full probe succeeds', () => {
  const repeat = recoverySequence()
  repeat.frame(0)
  assert.equal(repeat.frame().recovered, true)
  repeat.frame()
  assert.equal(repeat.frame(0).capacity, 1)
  assert.deepEqual(repeat.frame(), { capacity: 2, recovered: false })

  const stable = recoverySequence()
  stable.frame(0)
  assert.equal(stable.frame().recovered, true)
  assert.deepEqual([stable.frame().capacity, stable.frame().capacity, stable.frame().capacity], [1, 1, 2])
  stable.frame()
  stable.frame(0)
  assert.deepEqual(stable.frame(), { capacity: 2, recovered: true })
})

function cameraHarness(options) {
  let nextFrame, now = 1000
  const loaded = [], ran = []
  const counts = { 1: 1, 2: 1 }
  const track = { stop() {}, getSettings: () => ({}) }
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] }
  const handModel = async (_fileset, report, _delegate, _confidence, numHands = 2) => {
    loaded.push(numHands)
    report('GPU')
    return {
      detectForVideo() {
        ran.push(numHands)
        const count = counts[numHands]
        return { landmarks: Array.from({ length: count }, () => palm().landmarks[0]),
          handedness: Array.from({ length: count }, () => [{ categoryName: 'Left', score: .99 }]) }
      },
      close() {},
    }
  }
  const harness = hookHarness(path.join(root, 'hooks/useCameraFeed.ts'), 'useCameraFeed', name => {
    if (name === '@mediapipe/tasks-vision') return { FilesetResolver: { forVisionTasks: async () => ({}) } }
    if (name.endsWith('/visionRuntime')) return { HAND_LANDMARKER_THRESHOLDS: THRESHOLDS,
      createHandLandmarker: handModel, createPoseLandmarker: async () => ({ detectForVideo: () => ({ landmarks: [] }), close() {} }),
      buildFrameSample: (_time, hands, pose) => ({ hands, pose }),
    }
    if (name.endsWith('/handCapacity')) return load(path.join(root, 'services/landmarks/handCapacity.ts'))
    return load(path.resolve(root, 'hooks', name + '.ts'))
  }, () => [{ landmarkMode: 'hands', trackLiveTiming: true, ...options }], {
    navigator: { mediaDevices: { getUserMedia: async () => stream } },
    document: { hidden: false, createElement: () => ({ getContext: () => null }) },
    performance: { now: () => ++now },
    requestAnimationFrame: () => 1,
  })
  harness.render().videoRef.current = {
    videoWidth: 1280, videoHeight: 720, readyState: 2, play: async () => {},
    requestVideoFrameCallback(callback) { nextFrame = callback; return 1 },
    cancelVideoFrameCallback() { nextFrame = null },
  }
  return {
    harness, loaded, ran, counts,
    async start() {
      harness.render().toggleCamera()
      harness.render()
      await new Promise(resolve => setImmediate(resolve))
    },
    frames(n) { for (let i = 0; i < n; i++) nextFrame(now, { presentedFrames: i, mediaTime: now }) },
  }
}

test('camera runs the one-hand model while one hand is tracked and reports the active hand limit', async () => {
  const camera = cameraHarness({ adaptiveHandCapacity: true })
  await camera.start()
  assert.deepEqual(camera.loaded, [2, 1])
  camera.frames(7)
  assert.deepEqual(camera.ran, [2, 2, 2, 1, 1, 2, 1])
  assert.equal(camera.harness.render().getLiveTiming().latest.handCapacity, 1)

  camera.counts[2] = 2 // second hand appears
  camera.ran.length = 0
  camera.frames(3)
  assert.deepEqual(camera.ran, [1, 2, 2])
  assert.equal(camera.harness.render().getLiveTiming().latest.handCapacity, 2)

  camera.counts[2] = 1
  camera.frames(3) // back to one-hand mode
  camera.counts[1] = 0 // tracked hand lost
  camera.ran.length = 0
  camera.frames(2)
  assert.deepEqual(camera.ran, [1, 2])
  camera.harness.unmount()
})

test('camera loads and runs only the two-hand model when the option is off', async () => {
  const camera = cameraHarness({})
  await camera.start()
  assert.deepEqual(camera.loaded, [2])
  camera.frames(6)
  assert.deepEqual(camera.ran, [2, 2, 2, 2, 2, 2])
  assert.equal(camera.harness.render().getLiveTiming().latest.handCapacity, 2)
  camera.harness.unmount()
})

test('camera profiles a confirmed recovery and keeps the next scheduled two-hand probe', async () => {
  const camera = cameraHarness({ adaptiveHandCapacity: true })
  await camera.start()
  const feed = camera.harness.render()
  feed.startPerformanceProfile()
  camera.frames(4)
  camera.counts[1] = 0
  camera.frames(1)
  camera.counts[1] = 1
  camera.frames(3)
  camera.counts[2] = 2
  camera.frames(2)
  feed.stopPerformanceProfile()

  assert.deepEqual(camera.ran, [2, 2, 2, 1, 1, 2, 1, 1, 2, 2])
  const { trackerDiagnostics } = JSON.parse(feed.getPerformanceReport())
  assert.equal(trackerDiagnostics.calls.find(call => call.reason === 'confirmed-recovery').count, 1)
  const probe = trackerDiagnostics.calls.find(call => call.reason === 'periodic-probe')
  assert.equal(probe.rawHands, 2)
  assert.equal(camera.harness.render().getLiveTiming().latest.handCapacity, 2)
  camera.harness.unmount()
})
