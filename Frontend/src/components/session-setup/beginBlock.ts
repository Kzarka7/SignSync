import type { ReadinessState } from '../../hooks/useDeviceReadiness'
import type { BackendHealth } from '../../hooks/useBackendHealth'

// Why Begin conversation is held back, or null when it may start.
// Plan F1 (owner, 2026-12-20): block when the camera or the server is missing, and say which.
export type BeginBlock = 'devices' | 'server' | 'checking' | 'name' | null

export interface BeginBlockInput {
  camera: ReadinessState
  microphone: ReadinessState
  server: BackendHealth
  nameMissing: boolean
}

// A broken part wins over a check still running, so the reason shown is the one to fix.
export function beginBlockOf({ camera, microphone, server, nameMissing }: BeginBlockInput): BeginBlock {
  if (camera === 'error' || microphone === 'error') return 'devices'
  if (server === 'offline') return 'server'
  if (camera === 'checking' || microphone === 'checking' || server === 'checking') return 'checking'
  if (nameMissing) return 'name'
  return null
}
