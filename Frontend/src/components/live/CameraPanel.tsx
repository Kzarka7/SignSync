import { AlertTriangle, Loader2, VideoOff } from 'lucide-react'
import CameraToolbar from '../shared/CameraToolbar'
import type { CameraFeedState } from '../../hooks/useCameraFeed'
import type { ReactNode } from 'react'
import { t } from '../../i18n'

type NoticeFeed = Pick<CameraFeedState, 'enabled' | 'error' | 'modelError' | 'handsDetected' | 'lightLevel' | 'cameraReady'>

// The camera's warnings as plain messages, so a page can show them outside
// the picture (Live puts them in Sign recognition and keeps the camera clean).
export function cameraNotices(feed: NoticeFeed, showHandsWarning = true) {
  const notices: { id: string; text: string; alert: boolean }[] = []
  // t(): camera messages with a Filipino entry (the lost-camera notice, plan F2) are shown translated.
  if (feed.error) notices.push({ id: 'error', text: t(feed.error), alert: true })
  if (!feed.enabled || !feed.cameraReady || feed.error) return notices
  if (feed.modelError) notices.push({ id: 'model', text: feed.modelError, alert: true })
  else {
    if (showHandsWarning && !feed.handsDetected) notices.push({ id: 'hands', text: t("No hands detected — make sure your hands are visible in frame."), alert: false })
    if (feed.lightLevel === 'warning') notices.push({ id: 'light', text: t("Lighting is a little low — move closer to a window for better accuracy."), alert: false })
  }
  return notices
}

export function CameraNotices({ feed, className = '' }: { feed: NoticeFeed; className?: string }) {
  const notices = cameraNotices(feed)
  if (!notices.length) return null
  return (
    <ul className={`flex flex-col ${className.includes('gap-') ? '' : 'gap-1.5'} ${className}`} aria-label={t("Camera notices")}>
      {notices.map(notice => (
        <li key={notice.id} role={notice.alert ? 'alert' : 'status'}
          className="flex items-start gap-2 rounded-xl border border-amber/50 bg-amber-light px-3 py-2 text-sm font-medium text-amber-dark">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{notice.text}</span>
        </li>
      ))}
    </ul>
  )
}

export default function CameraPanel({ feed, countdown = null, showHandsWarning = true, topRightContent, showTiming = true, compact = false, showGuide = true, showNotices = true, showControls = true, offContent, mirror = false }: {
  // Show the picture flipped like a mirror (display only; landmarks use the unmirrored frames).
  mirror?: boolean
  feed: CameraFeedState
  countdown?: number | null
  showHandsWarning?: boolean
  topRightContent?: ReactNode
  showTiming?: boolean
  // Picture-in-picture on the Live stage: smaller notices so they don't cover the image.
  compact?: boolean
  // The dashed square that frames the signer (Setup, Lab); Live leaves it out.
  showGuide?: boolean
  // Warnings over the picture; off when the page shows CameraNotices elsewhere.
  showNotices?: boolean
  // Start/Stop and the on/off label over the picture (see CameraToolbar).
  showControls?: boolean
  // Shown in the middle of the picture while the camera is off (Live: Turn on the camera).
  offContent?: ReactNode
}) {
  const handsWarning = showHandsWarning && feed.enabled && !feed.error && !feed.modelError && !feed.handsDetected
  const lightWarning = feed.enabled && !feed.error && !feed.modelError && feed.lightLevel === 'warning'
  const notice = compact ? 'text-sm px-2 py-1.5' : 'text-base px-2.5 py-2'
  const message = compact ? 'text-sm' : 'text-base'

  return (
    <div>
      <div className="relative rounded-xl overflow-hidden bg-camera" style={{ aspectRatio: '16 / 9' }}>
        <CameraToolbar feed={feed} topRightContent={topRightContent} showTiming={showTiming} showControls={showControls} />

        {!feed.enabled ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/50 px-8 text-center">
            {/* The compact picture's toolbar already says "Camera off". */}
            {!compact && <VideoOff size={40} />}
            {offContent}
            {showNotices && <span className={message}>{t("The camera is off. Press Start (top left) to turn it on.")}</span>}
          </div>
        ) : feed.error ? (
          <div role={showNotices ? "alert" : undefined} className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-white/60 px-8 text-center">
            <VideoOff size={40} />
            {showNotices && <span className={`${message} leading-relaxed max-w-xs`}>{feed.error}</span>}
          </div>
        ) : (
          <>
            <video ref={feed.videoRef} muted playsInline className={`absolute inset-0 w-full h-full${mirror ? ' -scale-x-100' : ''}`} />
            <canvas ref={feed.canvasRef} className={`absolute inset-0 w-full h-full pointer-events-none${mirror ? ' -scale-x-100' : ''}`} />
            {showGuide && <div className="absolute border-[1.5px] border-dashed border-white/35 rounded-2xl pointer-events-none" style={{ inset: '14%' }} />}
            {!feed.cameraReady && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-camera/95 text-white/70">
                <Loader2 size={28} className="animate-spin" />
                <span className={message}>{t("Starting camera...")}</span>
              </div>
            )}
          </>
        )}

        {countdown !== null && feed.enabled && feed.cameraReady && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40 pointer-events-none" role="status" aria-live="polite" aria-atomic="true">
            <span className="sr-only">{t("Recording starts in")}{" "}</span>
            <span className="text-white font-bold text-8xl drop-shadow-lg tabular-nums">{countdown}</span>
          </div>
        )}

        {showNotices && feed.enabled && feed.cameraReady && (
          (handsWarning || lightWarning || feed.modelError) && (
            <div className={`absolute flex flex-col gap-1.5 z-10 ${compact ? 'bottom-2 left-2 right-2' : 'bottom-3 left-3 right-3'}`}>
              {feed.modelError && (
                <div role="alert" className={`bg-amber/15 border border-amber/50 text-camera-warn ${notice} font-medium rounded-lg flex items-center gap-2`}>
                  <AlertTriangle size={14} />
                  {feed.modelError}
                </div>
              )}
              {handsWarning && (
                <div className={`bg-amber/15 border border-amber/50 text-camera-warn ${notice} font-medium rounded-lg flex items-center gap-2`}>
                  <AlertTriangle size={14} />
                  {t("No hands detected — make sure your hands are visible in frame.")}
                </div>
              )}
              {lightWarning && (
                <div className={`bg-amber/15 border border-amber/50 text-camera-warn ${notice} font-medium rounded-lg flex items-center gap-2`}>
                  <AlertTriangle size={14} />
                  {t("Lighting is a little low — move closer to a window for better accuracy.")}
                </div>
              )}
            </div>
          )
        )}
      </div>
    </div>
  )
}
