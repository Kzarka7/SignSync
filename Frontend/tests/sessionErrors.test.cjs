// Plan F2: errors during a Live session. Each broken part pauses alone, says so at the stage's top left, and tries
// again by itself; the conversation is never touched.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')
const { hookHarness } = require('./helpers/hookHarness.cjs')

function manualTimers() {
  const pending = new Map(); let id = 0
  return { globals: { setTimeout: fn => { pending.set(++id, fn); return id }, clearTimeout: i => pending.delete(i) },
    run() { const fns = [...pending.values()]; pending.clear(); for (const fn of fns) fn() }, get size() { return pending.size } }
}

function micSetup() {
  const timers = manualTimers()
  const services = []
  class Service {
    constructor(language) { this.language = language; services.push(this) }
    start(onUpdate, onError) { this.onUpdate = onUpdate; this.onError = onError }
    stop() { this.stopped = true }
    pause() { this.paused = true }
    resume() { this.paused = false }
    async finish() { this.stopped = true; return this.final ?? null }
  }
  const h = hookHarness('src/hooks/useSpeechRecognition.ts', 'useSpeechRecognition', name => {
    if (name.endsWith('/speechEngine')) return { AutoSpeechRecognitionService: Service }
    if (name.endsWith('/joinWords')) return load('src/services/speech/joinWords.ts')
    if (name.endsWith('/speechOutputSettings')) return { getSpeechOutputSettings: () => ({ inputLanguage: 'en' }),
      subscribeSpeechOutputSettings: () => () => {}, updateSpeechOutputSettings: value => value, SPEECH_INPUT_TAGS: {} }
    return {}
  }, () => [], timers.globals)
  h.render()
  return { h, timers, services }
}

test('a microphone failure pauses only the mic, keeps the words heard, and tries again by itself', () => {
  const { h, timers, services } = micSetup()
  h.render().start()
  services[0].onUpdate({ text: 'please wait', isFinal: false })
  services[0].onError('Speech recognition error: network')
  let mic = h.render()
  assert.equal(mic.isListening, false)
  assert.equal(mic.retrying, true)
  assert.equal(mic.error, 'Speech recognition error: network')
  assert.equal(services[0].stopped, true)
  assert.equal(mic.transcript, 'please wait', 'the words heard so far stay')
  timers.run(); mic = h.render()
  assert.equal(services.length, 2)
  assert.equal(mic.isListening, true)
  assert.equal(mic.error, 'Speech recognition error: network', 'the notice stays until the mic works again')
  services[1].onUpdate({ text: 'here', isFinal: false })
  mic = h.render()
  assert.equal(mic.transcript, 'please wait here')
  assert.equal(mic.retrying, false)
  assert.equal(mic.error, null)
  h.unmount()
})

test('a retry that raises no error settles; Whisper\'s final pass keeps the words from before the retry', async () => {
  const { h, timers, services } = micSetup()
  h.render().start()
  services[0].onUpdate({ text: 'good morning', isFinal: false })
  h.render().pause() // SignSync speaks while the mic is down: the retry must start paused (echo guard, plan E7)
  services[0].onError('Offline speech failed: Failed to fetch')
  timers.run(); h.render()
  assert.equal(services[1].paused, true)
  timers.run() // the settle timer: no error since the restart
  let mic = h.render()
  assert.equal(mic.retrying, false)
  assert.equal(mic.error, null)
  services[1].final = { text: 'how are you', isFinal: true, confidence: 80 }
  const final = await h.render().finish()
  assert.deepEqual({ ...final }, { text: 'good morning how are you', confidence: 80 })
  h.unmount()
})

test('turning the mic off stops the retries and clears the notice; "aborted" is never retried', () => {
  const { h, timers, services } = micSetup()
  h.render().start()
  services[0].onError('The browser blocked the microphone.')
  assert.equal(h.render().retrying, true)
  h.render().stop()
  let mic = h.render()
  assert.equal(mic.retrying, false)
  assert.equal(mic.error, null)
  timers.run(); h.render()
  assert.equal(services.length, 1)
  h.render().start()
  services[1].onError('Speech recognition error: aborted')
  mic = h.render()
  assert.equal(mic.retrying, false)
  timers.run(); h.render()
  assert.equal(services.length, 2)
  h.unmount()
})

test('an unplugged camera says so, keeps trying, and comes back by itself when it is plugged in', async () => {
  const root = path.join(__dirname, '../src')
  let ended, plugged = true, deviceChange
  const track = () => ({ stop() {}, getSettings: () => ({}), addEventListener(type, fn) { if (type === 'ended') ended = fn } })
  const h = hookHarness(path.join(root, 'hooks/useCameraFeed.ts'), 'useCameraFeed', name => {
    if (name === '@mediapipe/tasks-vision') return { FilesetResolver: { forVisionTasks: async () => ({}) } }
    if (name.endsWith('/visionRuntime')) return { HAND_LANDMARKER_THRESHOLDS: {}, createHandLandmarker: async () => ({ close() {} }),
      createPoseLandmarker: async () => ({ close() {} }), buildFrameSample: () => ({}) }
    return load(path.resolve(root, 'hooks', name + '.ts'))
  }, () => [{ landmarkMode: 'both' }], {
    navigator: { mediaDevices: {
      getUserMedia: async () => { if (!plugged) throw Object.assign(Error('Requested device not found'), { name: 'NotFoundError' })
        const t = track(); return { getTracks: () => [t], getVideoTracks: () => [t] } },
      addEventListener(type, fn) { if (type === 'devicechange') deviceChange = fn },
      removeEventListener(type, fn) { if (deviceChange === fn) deviceChange = null },
    } },
    document: { hidden: false, createElement: () => ({ getContext: () => null }) },
    performance: { now: () => 1 },
    requestAnimationFrame: () => 1,
  })
  h.render().videoRef.current = { videoWidth: 1280, videoHeight: 720, readyState: 2, play: async () => {},
    requestVideoFrameCallback: () => 1, cancelVideoFrameCallback() {} }
  h.render().toggleCamera(); h.render()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.render().cameraReady, true)
  // Unplugged.
  plugged = false; ended()
  let feed = h.render()
  assert.equal(feed.cameraReady, false)
  assert.equal(feed.cameraLost, true)
  assert.match(feed.error, /camera was disconnected/)
  // Retried while still unplugged: the same notice, no other error.
  h.tickIntervals(); h.render()
  await new Promise(resolve => setImmediate(resolve))
  feed = h.render()
  assert.equal(feed.cameraLost, true)
  assert.match(feed.error, /camera was disconnected/)
  // Plugged back in.
  plugged = true; deviceChange(); h.render()
  await new Promise(resolve => setImmediate(resolve))
  feed = h.render()
  assert.equal(feed.cameraReady, true)
  assert.equal(feed.cameraLost, false)
  assert.equal(feed.error, null)
  assert.equal(deviceChange, null, 'no more retries once it is back')
  h.unmount()
})

test('a camera that takes longer to open than the retry interval still comes back', async () => {
  const root = path.join(__dirname, '../src')
  let ended, opens = [], deviceChange
  const track = () => ({ stop() {}, getSettings: () => ({}), addEventListener(type, fn) { if (type === 'ended') ended = fn } })
  const stream = () => { const t = track(); return { getTracks: () => [t], getVideoTracks: () => [t] } }
  let slow = false
  const h = hookHarness(path.join(root, 'hooks/useCameraFeed.ts'), 'useCameraFeed', name => {
    if (name === '@mediapipe/tasks-vision') return { FilesetResolver: { forVisionTasks: async () => ({}) } }
    if (name.endsWith('/visionRuntime')) return { HAND_LANDMARKER_THRESHOLDS: {}, createHandLandmarker: async () => ({ close() {} }),
      createPoseLandmarker: async () => ({ close() {} }), buildFrameSample: () => ({}) }
    return load(path.resolve(root, 'hooks', name + '.ts'))
  }, () => [{ landmarkMode: 'both' }], {
    navigator: { mediaDevices: { getUserMedia: () => slow ? new Promise(resolve => opens.push(() => resolve(stream()))) : Promise.resolve(stream()),
      addEventListener(type, fn) { if (type === 'devicechange') deviceChange = fn }, removeEventListener() {} } },
    document: { hidden: false, createElement: () => ({ getContext: () => null }) }, performance: { now: () => 1 }, requestAnimationFrame: () => 1,
  })
  const settle = async () => { h.render(); await new Promise(resolve => setImmediate(resolve)); return h.render() }
  h.render().videoRef.current = { videoWidth: 1280, videoHeight: 720, readyState: 2, play: async () => {},
    requestVideoFrameCallback: () => 1, cancelVideoFrameCallback() {} }
  h.render().toggleCamera(); await settle()
  slow = true; ended(); await settle()
  // Plugged in: the webcam announces its video and audio devices, and the 3 s retry comes round while it is opening.
  deviceChange(); await settle(); deviceChange(); await settle()
  h.tickIntervals(); await settle()
  assert.equal(opens.length, 1, 'an attempt that is still opening is not thrown away')
  opens[0]()
  const feed = await settle()
  assert.equal(feed.cameraReady, true)
  assert.equal(feed.cameraLost, false)
  h.unmount()
})

test('the stage banners name the paused part, the problem, and that it tries again by itself', () => {
  const { micNotice, recognitionPausedNotice } = load('src/services/landmarks/liveMessages.ts')
  assert.equal(recognitionPausedNotice('WebSocket closed'),
    "Sign recognition paused: the recognition server isn't responding. It restarts by itself once the backend is back.")
  assert.match(recognitionPausedNotice('Recognizer mismatch'), /different model\. Restart the backend; recognition restarts by itself\./)
  const cases = {
    'Speech recognition error: not-allowed': /browser blocked it\. Allow the microphone/,
    'The browser blocked the microphone.': /browser blocked it/,
    'Speech recognition error: audio-capture': /no microphone was found\. Plug one in\./,
    'Speech recognition error: network': /needs internet, and offline speech isn't set up/,
    'Offline speech is not set up. The SignSync server is not running. See Live settings › Speech recognition.': /SignSync server isn't responding\. Start the backend\./,
    'Offline speech is not set up. faster-whisper is not installed on the SignSync server. See Live settings › Speech recognition.': /offline speech \(Whisper\) isn't available/,
    'Offline speech failed: Failed to fetch': /SignSync server isn't responding/,
    'Speech recognition error: bad-grammar': /Microphone paused: bad-grammar/,
  }
  for (const [raw, expected] of Object.entries(cases)) {
    assert.match(micNotice(raw, true), expected, raw)
    assert.match(micNotice(raw, true), /It tries again by itself\.$/, raw)
    assert.doesNotMatch(micNotice(raw, false), /tries again/, raw)
  }
})
