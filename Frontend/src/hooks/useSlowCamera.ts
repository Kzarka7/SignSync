import { useEffect, useRef, useState } from 'react'
import type { LiveCameraTiming } from './useCameraFeed'
import { nextSlowCameraState, SLOW_CAMERA_IDLE, SLOW_CAMERA_POLL_MS } from '../services/landmarks/slowCamera'

// Plan C6: true while the camera's processed frame rate has stayed under about 15 fps.
// Reads the feed's recent timing once a second; no per-frame state.
export function useSlowCamera(getLiveTiming: () => LiveCameraTiming | null, active: boolean): boolean {
  const [slow, setSlow] = useState(false)
  const stateRef = useRef(SLOW_CAMERA_IDLE)
  const getRef = useRef(getLiveTiming)
  getRef.current = getLiveTiming
  useEffect(() => {
    stateRef.current = SLOW_CAMERA_IDLE
    setSlow(false)
    if (!active) return
    const id = setInterval(() => {
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
      const fps = hidden ? null : getRef.current()?.processedFps ?? null
      stateRef.current = nextSlowCameraState(stateRef.current, fps, Date.now())
      setSlow(stateRef.current.slow)
    }, SLOW_CAMERA_POLL_MS)
    return () => clearInterval(id)
  }, [active])
  return slow
}
