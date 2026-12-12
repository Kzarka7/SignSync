import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, AlertTriangle, Eye, EyeOff, X } from 'lucide-react'
import StepCircle from './StepCircle'
import Card from '../shared/Card'
import Button from '../shared/Button'
import CameraPanel from '../live/CameraPanel'
import { LIVE_RECOGNITION_CAMERA_OPTIONS, useCameraFeed } from '../../hooks/useCameraFeed'
import { CAMERA_CHECK_MS, evaluateCameraCheck, type CameraCheckResult, type CheckKey } from '../../services/landmarks/cameraCheck'
import type { LandmarkFrameSample } from '../../types/landmarks'
import { t } from '../../i18n'

const TITLES: Record<CheckKey, string> = { framing: 'Framing', hands: 'Hands', light: 'Light', distance: 'Distance' }

// Optional 5-second check with the same camera settings Live uses, plus a
// preview to see the framing; both can be closed again (the camera turns off).
export default function CameraCheckCard({ result, onResult, cameraBlocked = false }: {
  result: CameraCheckResult | null
  onResult: (result: CameraCheckResult) => void
  // The camera is not working (see Devices): nothing to check yet.
  cameraBlocked?: boolean
}) {
  const [phase, setPhase] = useState<'idle' | 'starting' | 'checking' | 'preview'>('idle')
  const [remaining, setRemaining] = useState(0)
  const samples = useRef<LandmarkFrameSample[]>([])
  const collecting = useRef(false)
  const light = useRef({ warnings: 0, samples: 0 })
  const feed = useCameraFeed({
    ...LIVE_RECOGNITION_CAMERA_OPTIONS,
    onFrame: sample => { if (collecting.current) samples.current.push(sample) },
  })
  const feedRef = useRef(feed)
  feedRef.current = feed

  // Once the camera and pose model are ready, collect for CAMERA_CHECK_MS.
  useEffect(() => {
    if (phase !== 'starting' || !feed.cameraReady) return
    samples.current = []
    light.current = { warnings: 0, samples: 0 }
    collecting.current = true
    setPhase('checking')
    const started = Date.now()
    setRemaining(Math.ceil(CAMERA_CHECK_MS / 1000))
    const tick = setInterval(() => {
      light.current.samples++
      if (feedRef.current.lightLevel === 'warning') light.current.warnings++
      setRemaining(Math.max(0, Math.ceil((CAMERA_CHECK_MS - (Date.now() - started)) / 1000)))
    }, 250)
    const done = setTimeout(() => {
      clearInterval(tick)
      collecting.current = false
      onResult(evaluateCameraCheck(samples.current, light.current.warnings, light.current.samples))
      setPhase('idle')
      if (feedRef.current.enabled) feedRef.current.toggleCamera() // free the camera for Live
    }, CAMERA_CHECK_MS)
    return () => { clearInterval(tick); clearTimeout(done); collecting.current = false }
  }, [phase, feed.cameraReady, onResult])

  function run() {
    if (!feed.enabled) feed.toggleCamera()
    setPhase('starting')
  }
  // Close the camera: stops a check that is running (no result) or a preview.
  function close() {
    collecting.current = false
    setPhase('idle')
    if (feed.enabled) feed.toggleCamera()
  }
  function preview() {
    if (!feed.enabled) feed.toggleCamera()
    setPhase('preview')
  }

  const showCamera = phase !== 'idle'
  const checking = phase === 'starting' || phase === 'checking'
  return (
    <Card className="border-border p-4 shadow-sm sm:p-5" aria-label={t("Camera check")}>
      <div className="mb-3 flex items-start gap-3">
        <StepCircle n={2} />
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-ink">{t("Camera check")}{" "}<span className="text-base font-normal text-text-2">{t("(optional)")}</span></h2>
          <p className="mt-1 text-base text-text-2">
            {t("Five seconds: sit as you will when signing and raise both hands to chest height.")}
          </p>
        </div>
      </div>
      {cameraBlocked && <p className="mb-3 rounded-lg bg-sky px-3 py-2 text-base text-text-2">{t("Fix the camera in Devices first, then run the check.")}</p>}
      {showCamera && (
        <div className="mb-3">
          <CameraPanel feed={feed} showHandsWarning={false} />
          {checking && (
            <p role="status" className="mt-2 text-base font-semibold text-signal">
              {phase === 'starting' ? t("Starting camera…") : t('Checking… {s}s — raise both hands', { s: remaining })}
            </p>
          )}
        </div>
      )}
      {feed.error && <p role="alert" className="mb-2 text-base text-danger">{feed.error}</p>}
      {result && !showCamera && (
        <ul className="mb-3 space-y-2" aria-label={t("Camera check results")}>
          {result.items.map(item => (
            <li key={item.key} className="flex items-start gap-2 text-base">
              {item.state === 'ok'
                ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-success" aria-label={t("OK")} />
                : <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-dark" aria-label={t("Needs attention")} />}
              <span><b className="text-ink">{t(TITLES[item.key])}:</b> <span className="text-text-2">{t(item.advice)}</span></span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {checking ? (
          <Button onClick={close}><X size={18} aria-hidden="true" />{t("Cancel check")}</Button>
        ) : (
          <>
            <Button disabled={cameraBlocked} onClick={run}>
              {result ? t("Check again") : t("Run camera check")}
            </Button>
            {phase === 'preview'
              ? <Button onClick={close}><EyeOff size={18} aria-hidden="true" />{t("Hide camera")}</Button>
              : <Button disabled={cameraBlocked} onClick={preview}><Eye size={18} aria-hidden="true" />{t("Show camera")}</Button>}
          </>
        )}
      </div>
      {result && !result.ok && !showCamera && (
        <p className="mt-2 text-xs text-text-2">{t("You can still start; recognition may be less accurate until these are fixed.")}</p>
      )}
    </Card>
  )
}
