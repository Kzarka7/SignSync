import { useEffect, useSyncExternalStore } from 'react'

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

// Session setup's Begin conversation opens Live in full screen (owner 2026-12-17). Called from the click,
// so the browser allows it; where it refuses, the stage still hides the sidebar.
export function enterStageFullscreen() {
  if (!on) toggleStageFullscreen()
}

export function exitStageFullscreen() {
  if (on) toggleStageFullscreen()
}

// Leaving Live ends full screen, so other pages get their sidebar back. The exit waits a tick: React's
// StrictMode (development) unmounts and remounts Live straight away, and an immediate exit there undid the full
// screen that Begin conversation had just turned on (owner 2026-12-17). A remount cancels the pending exit.
let pendingExit: ReturnType<typeof setTimeout> | null = null
export function useExitStageFullscreenOnLeave() {
  useEffect(() => {
    if (pendingExit) { clearTimeout(pendingExit); pendingExit = null }
    return () => { pendingExit = setTimeout(() => { pendingExit = null; exitStageFullscreen() }, 0) }
  }, [])
}

export function useStageFullscreen() {
  return useSyncExternalStore(
    listener => { listeners.add(listener); return () => listeners.delete(listener) },
    () => on,
    () => false,
  )
}
