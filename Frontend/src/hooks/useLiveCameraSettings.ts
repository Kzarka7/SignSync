import { useSyncExternalStore } from 'react'
import { getLiveCameraSettings, subscribeLiveCameraSettings, type LiveCameraSettings } from '../services/liveCameraSettings'

export function useLiveCameraSettings(): LiveCameraSettings {
  return useSyncExternalStore(subscribeLiveCameraSettings, getLiveCameraSettings, getLiveCameraSettings)
}
