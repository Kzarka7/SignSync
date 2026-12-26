// What the app needs from the 3D avatar, without importing three.js: hooks
// and pages depend on this interface; the viewer (loaded lazily) implements it.

export interface AvatarPlayOptions {
  /** 0.5 - 1.25; real seconds x speed = clip seconds. */
  speed: number
  /** Repeat the sequence with a short rest between repeats (Learn page). */
  loop?: boolean
  /** Index into the label list, when that sign starts (caption highlight). */
  onSignStart?: (index: number) => void
  /** The last sign has ended (not called after stop() or a new play()). */
  onFinished?: () => void
}

export interface AvatarEngine {
  /** Plays the labels in order, interrupting whatever plays now. Returns labels with no clip (skipped). */
  play(labels: readonly string[], options: AvatarPlayOptions): { missing: string[] }
  /** Back to the idle pose. */
  stop(): void
  setSpeed(speed: number): void
  has(label: string): boolean
}

export interface AvatarManifestClip {
  clip: string
  duration: number
  leadIn: number | null
  leadOut: number | null
}

/** public/models/avatar/avatar-manifest.json, written by scripts/syncAvatar.mjs. */
export interface AvatarManifest {
  schema: number
  version: string
  file: string
  bytes: number
  leads: boolean
  joints: string[]
  clips: Record<string, AvatarManifestClip>
}

export type AvatarView = 'front' | 'side'
/** 'figure': head to waist with room around (Live). 'sign': as large as the box allows, with the whole sign inside it (Learn). */
export type AvatarFraming = 'figure' | 'sign'

/** WebGL check without creating a renderer (cheap; called before loading three.js). */
export function webglAvailable(): boolean {
  try {
    if (typeof document === 'undefined') return false
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}
