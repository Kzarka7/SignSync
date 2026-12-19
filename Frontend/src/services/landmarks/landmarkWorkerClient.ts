// Plan C4: the main thread's side of the detection worker. One request at a time.
import type { WorkerDetect, WorkerHands, WorkerInit, WorkerReply } from './landmarkWorkerProtocol'
import type { PoseLandmarks } from './visionRuntime'

export type WorkerReady = Extract<WorkerReply, { type: 'ready' }>
export type WorkerHandsReply = Extract<WorkerReply, { type: 'hands' }>
export type WorkerPoseReply = Extract<WorkerReply, { type: 'pose' }>

export interface LandmarkWorkerClient {
  init(options: Omit<WorkerInit, 'type' | 'id'>): Promise<WorkerReady>
  // onHands runs as soon as the hands are out; the promise settles once the whole frame is done.
  detect(options: Omit<WorkerDetect, 'type' | 'id'>, onHands: (reply: WorkerHandsReply) => void): Promise<WorkerPoseReply | null>
  close(): void
}

export function createLandmarkWorker(): LandmarkWorkerClient {
  const worker = new Worker(new URL('../../workers/landmarkWorker.ts', import.meta.url), { type: 'module' })
  let nextId = 0
  let pending: { id: number; resolve: (reply: WorkerReply) => void; reject: (err: Error) => void; onHands?: (reply: WorkerHandsReply) => void; wantsPose?: boolean } | null = null
  let closed = false

  function fail(err: Error) {
    const job = pending
    pending = null
    job?.reject(err)
  }

  worker.onmessage = (event: MessageEvent<WorkerReply>) => {
    const reply = event.data
    const job = pending
    if (!job || reply.id !== job.id) return
    if (reply.type === 'error') return fail(new Error(reply.message))
    if (reply.type === 'hands') {
      job.onHands?.(reply)
      if (job.wantsPose) return
    }
    pending = null
    job.resolve(reply)
  }
  worker.onerror = (event) => { event.preventDefault(); fail(new Error(event.message || 'The detection worker stopped.')) }

  // A request waits for the one before it (for example a frame still in the worker when the camera restarts).
  let previous: Promise<unknown> = Promise.resolve()
  function send<T extends WorkerReply>(message: WorkerInit | WorkerDetect, extra: { onHands?: (reply: WorkerHandsReply) => void; wantsPose?: boolean } = {}, transfer: Transferable[] = []) {
    const run = previous.then(() => new Promise<T>((resolve, reject) => {
      if (closed) {
        if (message.type === 'detect') message.frame.close()
        return reject(new Error('The detection worker is closed.'))
      }
      pending = { id: message.id, resolve: resolve as (reply: WorkerReply) => void, reject, ...extra }
      worker.postMessage(message, transfer)
    }))
    previous = run.catch(() => {})
    return run
  }

  return {
    init: options => send<WorkerReady>({ type: 'init', id: ++nextId, ...options }),
    async detect(options, onHands) {
      const reply = await send<WorkerHandsReply | WorkerPoseReply>({ type: 'detect', id: ++nextId, ...options },
        { onHands, wantsPose: options.runPose }, [options.frame])
      return reply.type === 'pose' ? reply : null
    },
    close() {
      closed = true
      fail(new Error('The detection worker is closed.'))
      worker.terminate()
    },
  }
}

export type { WorkerHands, PoseLandmarks }
