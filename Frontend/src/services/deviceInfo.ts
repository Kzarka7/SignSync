// Device facts for camera diagnostics exports ("2026-12-17 Live Function Improvement Plan", C1): whether the laptop
// ran on battery and which GPU the browser renders with, so a slow outside run can be explained from its export.
// Both are read only for Developer mode diagnostics; nothing is sent anywhere.

export interface BatteryReading { charging: boolean; level: number }

interface BatteryLike { charging: boolean; level: number }
type NavigatorWithBattery = { getBattery?: () => Promise<BatteryLike>; brave?: unknown }

let battery: BatteryLike | null = null
let batteryRequest: Promise<BatteryLike | null> | null = null

// Starts reading the battery (BatteryManager stays live, so later readings are current). Resolves to null where the
// browser has no Battery API (Firefox, Safari) or refuses it, and in Brave, whose API always answers "charging, 100%"
// whatever the laptop does (its fingerprinting protection), so a run on battery would be recorded as plugged in.
export function loadBattery(nav: NavigatorWithBattery | undefined = typeof navigator === 'undefined' ? undefined : navigator as NavigatorWithBattery) {
  batteryRequest ??= (async () => {
    try { battery = nav?.brave ? null : (await nav?.getBattery?.()) ?? null } catch { battery = null }
    return battery
  })()
  return batteryRequest
}

// The battery now, or null when unknown (not loaded yet or not available).
export function batteryNow(): BatteryReading | null {
  if (!battery) return null
  return { charging: battery.charging, level: Math.round(battery.level * 100) / 100 }
}

let gpu: string | null | undefined

interface GlLike {
  RENDERER: number
  getExtension(name: string): unknown
  getParameter(name: number): unknown
}

// The GPU name the browser reports through WebGL (the unmasked renderer where allowed), read once.
export function gpuRenderer(create: () => GlLike | null = defaultContext): string | null {
  if (gpu !== undefined) return gpu
  try {
    const gl = create()
    if (!gl) return (gpu = null)
    const info = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null
    const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
    ;(gl.getExtension('WEBGL_lose_context') as { loseContext(): void } | null)?.loseContext()
    gpu = typeof name === 'string' && name ? name : null
  } catch { gpu = null }
  return gpu
}

function defaultContext(): GlLike | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  return (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as GlLike | null
}

// For tests.
export function resetDeviceInfo() { battery = null; batteryRequest = null; gpu = undefined }
