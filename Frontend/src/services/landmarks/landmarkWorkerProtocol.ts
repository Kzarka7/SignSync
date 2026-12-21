// Plan C4: messages between useCameraFeed and the detection worker (workers/landmarkWorker.ts).
import type { HandLandmarkerResult } from '@mediapipe/tasks-vision'
import type { TrackerDelegate } from '../cameraProfile'
import type { HandDelegatePreference, HandThresholds, PoseLandmarks } from './visionRuntime'

export type WorkerInit = {
  type: 'init'
  id: number
  hands: boolean
  singleHand: boolean
  pose: boolean
  handDelegate: HandDelegatePreference
  handThresholds: HandThresholds
}

export type WorkerDetect = {
  type: 'detect'
  id: number
  // Transferred: the worker closes it.
  frame: ImageBitmap
  timestamp: number
  capacity: 1 | 2
  runHands: boolean
  runPose: boolean
}

export type WorkerRequest = WorkerInit | WorkerDetect

// Plain, cloneable copies of the MediaPipe results.
export type WorkerHands = Pick<HandLandmarkerResult, 'landmarks' | 'worldLandmarks' | 'handedness' | 'handednesses'>

export type WorkerReply =
  | { type: 'ready'; id: number; handDelegate: string; handFallback: string; poseDelegate: string; poseFallback: string;
      singleHand: boolean; oneHandDelegate: TrackerDelegate | null; poseInitializationError?: string }
  // Hands are sent first so the frame completes without waiting for pose.
  | { type: 'hands'; id: number; result: WorkerHands | null; handMs: number; trackerMs: number; capacity: 1 | 2; singleHandFailed: boolean }
  | { type: 'pose'; id: number; result: PoseLandmarks | null; poseMs: number }
  | { type: 'error'; id: number; message: string }
