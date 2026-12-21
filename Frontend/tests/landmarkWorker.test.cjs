// Plan C4: MediaPipe detection in a Web Worker. The worker and its client are run with fakes:
// no MediaPipe, no browser.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

function run(relativePath, context) {
  const file = path.resolve(__dirname, '../src', relativePath)
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText.replace(/import\.meta\.url/g, '"file:///src/services/landmarks/client.js"')
  const exports = {}
  vm.runInNewContext(code, { exports, console, performance, Promise, Error, ...context }, { filename: file })
  return exports
}
// Values made in the test's vm context compare by content.
const plain = value => JSON.parse(JSON.stringify(value))
const flush = () => new Promise(resolve => setImmediate(resolve))

function startWorker({ singleFails = false } = {}) {
  const replies = [], created = []
  const self = { postMessage: reply => replies.push(reply) }
  const landmarker = (numHands) => ({
    numHands, closed: false,
    detectForVideo(frame, timestamp) {
      if (numHands === 1 && singleFails) throw new Error('one-hand failed')
      return { landmarks: [[{ x: 0.5, y: 0.5, z: 0 }]], worldLandmarks: [], handedness: [[{ categoryName: 'Left' }]], handednesses: [], extra: () => {} }
    },
    close() { this.closed = true },
  })
  run('workers/landmarkWorker.ts', {
    self,
    require: name => {
      if (name === '@mediapipe/tasks-vision') return { FilesetResolver: { forVisionTasks: async () => ({}) } }
      if (name.endsWith('/visionRuntime')) return {
        WASM_BASE_URL: '/wasm',
        createHandLandmarker: async (_fileset, report, _delegate, _confidence, numHands = 2) => {
          if (numHands === 1) report('CPU', 'one-hand GPU setup failed')
          else report('GPU')
          const m = landmarker(numHands)
          created.push(m)
          return m
        },
        createPoseLandmarker: async (_fileset, report) => { report('GPU'); return { detectForVideo: () => ({ landmarks: [[{ x: 0.4, y: 0.3, z: 0 }]], segmentationMasks: [] }), close() {} } },
      }
      return {}
    },
  })
  const send = async message => { self.onmessage({ data: message }); await flush(); await flush() }
  const frame = () => ({ closed: false, close() { this.closed = true } })
  return { replies, send, frame, created, self }
}

test('the worker loads the models once and says which processor each uses', async () => {
  const w = startWorker()
  await w.send({ type: 'init', id: 1, hands: true, singleHand: true, pose: true, handDelegate: 'GPU', handThresholds: { minHandDetectionConfidence: 0.35, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 } })
  assert.deepEqual(plain(w.replies), [{ type: 'ready', id: 1, handDelegate: 'GPU', handFallback: '', poseDelegate: 'GPU', poseFallback: '',
    singleHand: true, oneHandDelegate: { delegate: 'CPU', fallback: 'one-hand GPU setup failed' } }])
  assert.equal(w.created.length, 2)
  assert.equal(typeof w.self.import, 'function', 'module workers get a loader for the MediaPipe WASM script')
})

test('hands are sent before the pose, as plain data, and the frame is released', async () => {
  const w = startWorker()
  await w.send({ type: 'init', id: 1, hands: true, singleHand: false, pose: true, handDelegate: 'GPU', handThresholds: { minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 } })
  const frame = w.frame()
  await w.send({ type: 'detect', id: 2, frame, timestamp: 10, capacity: 2, runHands: true, runPose: true })
  const [hands, pose] = w.replies.slice(1)
  assert.equal(hands.type, 'hands')
  assert.equal(hands.capacity, 2)
  assert.deepEqual(plain(Object.keys(hands.result).sort()), ['handedness', 'handednesses', 'landmarks', 'worldLandmarks'])
  assert.equal(pose.type, 'pose')
  assert.deepEqual(plain(Object.keys(pose.result)), ['landmarks'])
  assert.equal(frame.closed, true)
})

test('a frame without pose gets only a hands reply', async () => {
  const w = startWorker()
  await w.send({ type: 'init', id: 1, hands: true, singleHand: false, pose: true, handDelegate: 'GPU', handThresholds: { minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 } })
  await w.send({ type: 'detect', id: 2, frame: w.frame(), timestamp: 10, capacity: 2, runHands: true, runPose: false })
  assert.deepEqual(plain(w.replies.slice(1).map(r => r.type)), ['hands'])
})

test('a failing one-hand model falls back to two-hand tracking and says so', async () => {
  const w = startWorker({ singleFails: true })
  await w.send({ type: 'init', id: 1, hands: true, singleHand: true, pose: false, handDelegate: 'GPU', handThresholds: { minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 } })
  await w.send({ type: 'detect', id: 2, frame: w.frame(), timestamp: 10, capacity: 1, runHands: true, runPose: false })
  const hands = w.replies[1]
  assert.equal(hands.singleHandFailed, true)
  assert.equal(hands.capacity, 2)
  assert.equal(hands.result.landmarks.length, 1)
  assert.ok(hands.trackerMs >= 0 && hands.trackerMs <= hands.handMs)
})

function startClient() {
  const workers = []
  class FakeWorker {
    constructor(url, options) { this.url = String(url); this.options = options; this.posted = []; workers.push(this) }
    postMessage(message, transfer) { this.posted.push({ message, transfer }) }
    terminate() { this.terminated = true }
    reply(data) { this.onmessage({ data }) }
  }
  const { createLandmarkWorker } = run('services/landmarks/landmarkWorkerClient.ts', { Worker: FakeWorker, URL, require: () => ({}) })
  return { client: createLandmarkWorker(), workers }
}

test('the client starts a module worker and transfers each frame', async () => {
  const { client, workers } = startClient()
  assert.equal(workers[0].options.type, 'module')
  assert.match(workers[0].url, /workers\/landmarkWorker\.ts$/)
  const frame = { close() {} }
  const seen = []
  const done = client.detect({ frame, timestamp: 5, capacity: 2, runHands: true, runPose: true }, reply => seen.push(reply.type))
  await flush()
  const { message, transfer } = workers[0].posted[0]
  assert.equal(transfer[0], frame)
  workers[0].reply({ type: 'hands', id: message.id, result: null, handMs: 3, capacity: 2, singleHandFailed: false })
  assert.deepEqual(plain(seen), ['hands'], 'hands are handed over before the pose arrives')
  workers[0].reply({ type: 'pose', id: message.id, result: null, poseMs: 4 })
  assert.equal((await done).poseMs, 4)
})

test('requests wait their turn, and an error rejects only its own request', async () => {
  const { client, workers } = startClient()
  const first = client.detect({ frame: { close() {} }, timestamp: 1, capacity: 2, runHands: true, runPose: false }, () => {})
  const second = client.detect({ frame: { close() {} }, timestamp: 2, capacity: 2, runHands: true, runPose: false }, () => {})
  await flush()
  assert.equal(workers[0].posted.length, 1, 'the second frame is not sent while the first is in the worker')
  workers[0].reply({ type: 'error', id: workers[0].posted[0].message.id, message: 'boom' })
  await assert.rejects(first, /boom/)
  await flush()
  assert.equal(workers[0].posted.length, 2)
  workers[0].reply({ type: 'hands', id: workers[0].posted[1].message.id, result: null, handMs: 1, capacity: 2, singleHandFailed: false })
  assert.equal(await second, null)
})

test('closing the client stops the worker and releases frames still waiting', async () => {
  const { client, workers } = startClient()
  const first = client.detect({ frame: { close() {} }, timestamp: 1, capacity: 2, runHands: true, runPose: false }, () => {})
  const waiting = { closed: false, close() { this.closed = true } }
  const second = client.detect({ frame: waiting, timestamp: 2, capacity: 2, runHands: true, runPose: false }, () => {})
  await flush()
  client.close()
  await assert.rejects(first, /closed/)
  await assert.rejects(second, /closed/)
  assert.equal(workers[0].terminated, true)
  assert.equal(waiting.closed, true)
})
