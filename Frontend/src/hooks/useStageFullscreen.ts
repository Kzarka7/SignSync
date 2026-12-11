import { useSyncExternalStore } from 'react'

// Live's full screen: the stage takes the whole window (App.tsx hides the
// sidebar) and the browser goes full screen when it allows it. The app-side
// state does not depend on the browser, so the sidebar hides even where the
// Fullscreen API is refused; leaving browser full screen (Esc) ends both.
let on = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(listener => listener())

function set(next: boolean) {
  if (on === next) return
  on = next
  emit()
}

if (typeof document !== 'undefined') {
  let wasBrowserFullscreen = false
  document.addEventListener('fullscreenchange', () => {
    const now = !!document.fullscreenElement
    if (wasBrowserFullscreen && !now) set(false)
    wasBrowserFullscreen = now
  })
}

export function toggleStageFullscreen() {
  if (on) {
    set(false)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
  } else {
    set(true)
    void document.documentElement.requestFullscreen?.().catch(() => undefined)
  }
}

export function exitStageFullscreen() {
  if (on) toggleStageFullscreen()
}

export function useStageFullscreen() {
  return useSyncExternalStore(
    listener => { listeners.add(listener); return () => listeners.delete(listener) },
    () => on,
    () => false,
  )
}
