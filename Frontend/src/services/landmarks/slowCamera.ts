// Plan C6: warn at the stage's top left when the camera's processed frame rate stays low.
// It shows after SLOW_CAMERA_HOLD_MS under SLOW_CAMERA_FPS and clears only after the same
// time at or above SLOW_CAMERA_CLEAR_FPS, so a rate hovering near 15 fps does not flicker.
export const SLOW_CAMERA_FPS = 15
export const SLOW_CAMERA_CLEAR_FPS = 18
export const SLOW_CAMERA_HOLD_MS = 3000
export const SLOW_CAMERA_POLL_MS = 1000
export const SLOW_CAMERA_MESSAGE = 'Camera is slow: plug in the laptop or close other apps.'

export type SlowCameraState = { slow: boolean; since: number | null }
export const SLOW_CAMERA_IDLE: SlowCameraState = { slow: false, since: null }

// `fps` is the recent processed frame rate, or null when there is none (camera off, tab hidden):
// then the warning resets, since a hidden tab's rate says nothing about the camera.
export function nextSlowCameraState(state: SlowCameraState, fps: number | null, now: number): SlowCameraState {
  if (fps === null || !Number.isFinite(fps)) return SLOW_CAMERA_IDLE
  const leaving = state.slow ? fps >= SLOW_CAMERA_CLEAR_FPS : fps < SLOW_CAMERA_FPS
  if (!leaving) return state.since === null ? state : { slow: state.slow, since: null }
  const since = state.since ?? now
  if (now - since >= SLOW_CAMERA_HOLD_MS) return { slow: !state.slow, since: null }
  return since === state.since ? state : { slow: state.slow, since }
}
