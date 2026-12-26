// The 3D avatar canvas. Loaded lazily (React.lazy in AvatarView), so three.js
// is downloaded only when a page shows the avatar.
import { useEffect, useRef } from 'react'
import { loadAvatarAsset } from '../../services/avatar/avatarAsset'
import type { AvatarEngine, AvatarFraming, AvatarView } from '../../services/avatar/avatarEngine'
import { AvatarViewer } from '../../services/avatar/avatarViewer'

export interface AvatarStageProps {
  onEngine?: (engine: AvatarEngine | null) => void
  onStatus?: (status: 'loading' | 'ready' | 'error', reason?: string) => void
  mirror?: boolean
  view?: AvatarView
  zoom?: number
  /** 'sign': as large as the box allows, with the whole sign inside it (Learn). */
  framing?: AvatarFraming
  /** Hold the resting avatar still (no idle breathing); replies still play. */
  still?: boolean
  className?: string
  label?: string
}

export default function AvatarStage({ onEngine, onStatus, mirror = false, view = 'front', zoom = 1, framing = 'figure', still = false, className = '', label }: AvatarStageProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<AvatarViewer | null>(null)
  const callbacks = useRef({ onEngine, onStatus })
  callbacks.current = { onEngine, onStatus }
  const display = useRef({ mirror, view, zoom, framing, still })
  display.current = { mirror, view, zoom, framing, still }

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let cancelled = false
    let resize: ResizeObserver | null = null
    let intersect: IntersectionObserver | null = null
    const onVisibility = () => viewer.current?.setVisible(document.visibilityState === 'visible')
    callbacks.current.onStatus?.('loading')

    loadAvatarAsset().then(asset => {
      if (cancelled) return
      const v = new AvatarViewer(element, asset)
      viewer.current = v
      v.setMirror(display.current.mirror)
      v.setView(display.current.view)
      v.setZoom(display.current.zoom)
      v.setFraming(display.current.framing)
      v.setStill(display.current.still)
      const size = () => v.resize(element.clientWidth, element.clientHeight)
      size()
      resize = new ResizeObserver(size)
      resize.observe(element)
      intersect = new IntersectionObserver(([entry]) => v.setVisible(entry.isIntersecting && document.visibilityState === 'visible'))
      intersect.observe(element)
      document.addEventListener('visibilitychange', onVisibility)
      callbacks.current.onStatus?.('ready')
      callbacks.current.onEngine?.(v)
    }).catch(error => {
      if (cancelled) return
      console.error('3D avatar failed to load; showing sign cards instead.', error)
      callbacks.current.onStatus?.('error', error instanceof Error ? error.message : String(error))
    })

    return () => {
      cancelled = true
      resize?.disconnect()
      intersect?.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      if (viewer.current) {
        callbacks.current.onEngine?.(null)
        viewer.current.dispose()
        viewer.current = null
      }
    }
  }, [])

  useEffect(() => { viewer.current?.setMirror(mirror) }, [mirror])
  useEffect(() => { viewer.current?.setView(view) }, [view])
  useEffect(() => { viewer.current?.setZoom(zoom) }, [zoom])
  useEffect(() => { viewer.current?.setFraming(framing) }, [framing])
  useEffect(() => { viewer.current?.setStill(still) }, [still])

  return <canvas ref={canvas} className={`block h-full w-full ${className}`} role="img" aria-label={label} />
}
