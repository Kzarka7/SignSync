// Loads the synced avatar (manifest + GLB) once per page visit. Imported only
// by the lazily loaded viewer, so three.js stays out of the main bundle.
import type { AnimationClip, Object3D } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { AvatarManifest } from './avatarEngine'

export const AVATAR_BASE = `${import.meta.env.BASE_URL}models/avatar/`

export interface AvatarAsset {
  manifest: AvatarManifest
  scene: Object3D
  clips: Map<string, AnimationClip>
}

let pending: Promise<AvatarAsset> | null = null

export function loadAvatarAsset(): Promise<AvatarAsset> {
  pending ??= load().catch(error => {
    pending = null  // allow a retry on the next mount
    throw error
  })
  return pending
}

async function load(): Promise<AvatarAsset> {
  const response = await fetch(`${AVATAR_BASE}avatar-manifest.json`, { cache: 'no-cache' })
  if (!response.ok) throw new Error(`Avatar manifest: HTTP ${response.status}`)
  const manifest = (await response.json()) as AvatarManifest
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  const gltf = await loader.loadAsync(`${AVATAR_BASE}${manifest.file}`)
  const clips = new Map<string, AnimationClip>()
  for (const [label, entry] of Object.entries(manifest.clips)) {
    const clip = gltf.animations.find(a => a.name === entry.clip)
    if (clip) clips.set(label, clip)
  }
  return { manifest, scene: gltf.scene, clips }
}
