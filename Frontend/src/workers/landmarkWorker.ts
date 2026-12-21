// Plan C4: MediaPipe hand and pose detection off the page's main thread.
// Receives one ImageBitmap per frame (already resized and brightened on the main thread),
// replies with the hand landmarks first and the pose after.
import { FilesetResolver, type HandLandmarker, type PoseLandmarker } from '@mediapipe/tasks-vision'
import { WASM_BASE_URL, createHandLandmarker, createPoseLandmarker } from '../services/landmarks/visionRuntime'
import type { WorkerHands, WorkerReply, WorkerRequest } from '../services/landmarks/landmarkWorkerProtocol'
import type { TrackerDelegate } from '../services/cameraProfile'

type WorkerScope = {
  postMessage(message: WorkerReply): void
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  import?: (url: string) => Promise<void>
}
const scope = self as unknown as WorkerScope

// MediaPipe loads its WASM glue with importScripts, which module workers lack; it then calls
// self.import. The glue is a classic script declaring `var ModuleFactory`, so it is run at global
// scope (indirect eval), where that var becomes the global MediaPipe looks for.
scope.import = async (url: string) => {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`)
  const code = await response.text()
  ;(0, eval)(code)
}

let hands: HandLandmarker | null = null
let single: HandLandmarker | null = null
let pose: PoseLandmarker | null = null
// Requests run one at a time, in order: a detect never overlaps an init.
let queue: Promise<void> = Promise.resolve()

function plainHands(result: WorkerHands): WorkerHands {
  return { landmarks: result.landmarks, worldLandmarks: result.worldLandmarks, handedness: result.handedness, handednesses: result.handednesses }
}

async function init(message: Extract<WorkerRequest, { type: 'init' }>) {
  hands?.close(); single?.close(); pose?.close()
  hands = single = pose = null
  const fileset = await FilesetResolver.forVisionTasks(WASM_BASE_URL)
  let handDelegate = 'disabled', handFallback = '', poseDelegate = 'disabled', poseFallback = ''
  let oneHandDelegate: TrackerDelegate | null = null
  let poseInitializationError: string | undefined
  if (message.hands) {
    hands = await createHandLandmarker(fileset, (delegate, fallback = '') => { handDelegate = delegate; handFallback = fallback },
      message.handDelegate, message.handThresholds)
  }
  if (message.singleHand) {
    try {
      single = await createHandLandmarker(fileset, (delegate, fallback = '') => { oneHandDelegate = { delegate, fallback } },
        message.handDelegate, message.handThresholds, 1)
    } catch (err) {
      oneHandDelegate = { delegate: 'unavailable', fallback: '', initializationError: String(err) }
      console.warn('[landmarkWorker] One-hand landmarker unavailable; using two-hand tracking only:', err)
    }
  }
  if (message.pose) {
    try {
      pose = await createPoseLandmarker(fileset, (delegate, fallback = '') => { poseDelegate = delegate; poseFallback = fallback })
    } catch (err) {
      if (!message.hands) throw err
      poseDelegate = 'unavailable'
      poseInitializationError = String(err)
      console.error('[landmarkWorker] Pose model loading error:', err)
    }
  }
  scope.postMessage({ type: 'ready', id: message.id, handDelegate, handFallback, poseDelegate, poseFallback,
    singleHand: !!single, oneHandDelegate, ...(poseInitializationError && { poseInitializationError }) })
}

function detect(message: Extract<WorkerRequest, { type: 'detect' }>) {
  const { frame, timestamp } = message
  try {
    let capacity = message.capacity === 1 && single ? 1 : 2 as 1 | 2
    let singleHandFailed = false
    let result: WorkerHands | null = null
    const handStart = performance.now()
    let trackerStart = handStart
    if (message.runHands && hands) {
      if (capacity === 1) {
        try {
          result = single!.detectForVideo(frame, timestamp)
        } catch (err) {
          console.warn('[landmarkWorker] One-hand landmarker failed; using two-hand tracking only:', err)
          single?.close()
          single = null
          singleHandFailed = true
          capacity = 2
          trackerStart = performance.now()
        }
      }
      if (capacity === 2) result = hands.detectForVideo(frame, timestamp)
    }
    const handEnd = result ? performance.now() : handStart
    const handMs = handEnd - handStart
    const trackerMs = result ? handEnd - trackerStart : 0
    scope.postMessage({ type: 'hands', id: message.id, result: result && plainHands(result), handMs, trackerMs, capacity, singleHandFailed })
    if (message.runPose) {
      const poseStart = performance.now()
      const found = pose?.detectForVideo(frame, timestamp) ?? null
      scope.postMessage({ type: 'pose', id: message.id, result: found && { landmarks: found.landmarks }, poseMs: found ? performance.now() - poseStart : 0 })
    }
  } finally {
    frame.close()
  }
}

scope.onmessage = (event) => {
  const message = event.data
  queue = queue.then(async () => {
    try {
      if (message.type === 'init') await init(message)
      else detect(message)
    } catch (err) {
      if (message.type === 'detect') message.frame.close?.()
      scope.postMessage({ type: 'error', id: message.id, message: err instanceof Error ? err.message : String(err) })
    }
  })
}
