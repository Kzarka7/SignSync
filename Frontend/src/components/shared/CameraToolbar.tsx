import { Play, Square } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { CameraFeedState, LiveCameraTiming } from '../../hooks/useCameraFeed'
import { t } from '../../i18n'

const cameraControlClass = 'inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/40 bg-black/70 px-2.5 text-sm font-semibold text-white'
// Status reads as a label, not a button: round, borderless, with a dot (finding L4).
const cameraStatusClass = 'inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-sm text-white'

export type CameraToolbarFeed = Pick<CameraFeedState, 'enabled' | 'cameraReady' | 'error' | 'modelError' | 'toggleCamera'>
  & Partial<Pick<CameraFeedState, 'getLiveTiming'>>

export default function CameraToolbar({ feed, cameraToggleDisabled = false, topRightContent, showTiming = true, showControls = true }: {
  feed: CameraToolbarFeed
  cameraToggleDisabled?: boolean
  topRightContent?: ReactNode
  // Inference time, FPS and delegate: developer detail. Live shows it only in Developer mode.
  showTiming?: boolean
  // Start/Stop and the on/off label. Live leaves them out: the camera is
  // turned on from Sign recognition and the picture shows only the FPS.
  showControls?: boolean
}) {
  const [timing, setTiming] = useState<LiveCameraTiming | null>(null)
  const readTiming = feed.getLiveTiming
  const active = feed.enabled && feed.cameraReady && !feed.error && !feed.modelError

  useEffect(() => {
    if (!active || !readTiming) {
      setTiming(null)
      return
    }
    const refresh = () => setTiming(readTiming())
    refresh()
    const timer = setInterval(refresh, 250)
    return () => clearInterval(timer)
  }, [active, readTiming])

  const live = active ? timing : null
  const handCount = live?.latest.handCount ?? 0
  const delegates = [live?.handDelegate, live?.poseDelegate].filter(Boolean)
  const delegate = delegates.every(value => value === delegates[0]) ? delegates[0] : delegates.join(' + ')
  const state = feed.error || feed.modelError ? t('Camera problem') : feed.enabled ? (feed.cameraReady ? t('Camera on') : t('Starting…')) : t('Camera off')
  const stateDot = feed.error || feed.modelError ? 'bg-danger' : feed.enabled && feed.cameraReady ? 'bg-success' : 'bg-white/60'

  return (
    <div className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-start justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {showControls && <button type="button" onClick={feed.toggleCamera} disabled={cameraToggleDisabled} aria-label={feed.enabled ? t("Stop camera") : t("Start camera")}
          className={`${cameraControlClass} transition-colors duration-150 hover:bg-black/90 disabled:opacity-50`}>
          {feed.enabled ? <Square aria-hidden="true" size={12} /> : <Play aria-hidden="true" size={12} />}
          {feed.enabled ? t("Stop") : t("Start")}
        </button>}
        {live && showTiming ? (
          <span className={cameraControlClass}
            title={t("Latest hands and pose inference time, processed FPS, and inference delegate")}>
            <span aria-hidden="true" className="size-2 rounded-full bg-success" />
            {t("Live ML")}
            <span className="border-l border-white/30 pl-1.5 text-xs font-normal tabular-nums">
              {Math.round(live.latest.handMs + live.latest.poseMs)} ms
              {' · '}{live.processedFps?.toFixed(1) ?? '—'}{" "}{t("FPS")}
              {delegate ? ` · ${delegate}` : ''}
            </span>
          </span>
        ) : (
          showControls && (readTiming || !showTiming) && <span className={cameraStatusClass} role="status"><span aria-hidden="true" className={`size-2 rounded-full ${stateDot}`} />{state}</span>
        )}
      </div>
      {(topRightContent || (live && handCount > 0)) && (
        <div className="ml-auto flex min-w-0 max-w-full flex-col items-end gap-2">
          {topRightContent}
          {live && handCount > 0 && <span className={cameraStatusClass}>
            {handCount === 1 ? t('1 hand') : t('{n} hands', { n: handCount })}
            {handCount === 1 && live.latest.singleHandSide && ` · ${live.latest.singleHandSide}`}
          </span>}
        </div>
      )}
    </div>
  )
}

