import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, AlertTriangle } from 'lucide-react'
import Card from '../shared/Card'
import Button from '../shared/Button'
import CameraPanel from '../live/CameraPanel'
import { LIVE_RECOGNITION_CAMERA_OPTIONS, useCameraFeed } from '../../hooks/useCameraFeed'
import { CAMERA_CHECK_MS, evaluateCameraCheck, type CameraCheckResult, type CheckKey } from '../../services/landmarks/cameraCheck'
import type { LandmarkFrameSample } from '../../types/landmarks'
import { t } from '../../i18n'

const TITLES: Record<CheckKey, string> = { framing: 'Framing', hands: 'Hands', light: 'Light', distance: 'Distance' }

// Optional 5-second check with the same camera settings Live uses.
export default function CameraCheckCard({ result, onResult }: {
  result: CameraCheckResult | null
  onResult: (result: CameraCheckResult) => void
}) {
  const [phase, setPhase] = useState<'idle' | 'starting' | 'checking'>('idle')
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

  const showCamera = phase !== 'idle'
  return (
    <Card className="border-border p-4 shadow-sm sm:p-5" aria-label={t("Camera check")}>
      <h2 className="text-lg font-bold text-ink">{t("Camera check (optional)")}</h2>
      <p className="mb-3 text-base text-text-2">
        {t("Five seconds: sit as you will when signing and raise both hands to chest height.")}
      </p>
      {showCamera && (
        <div className="mb-3">
          <CameraPanel feed={feed} showHandsWarning={false} />
          <p role="status" className="mt-2 text-base font-semibold text-signal">
            {phase === 'starting' ? t("Starting camera…") : t('Checking… {s}s — raise both hands', { s: remaining })}
          </p>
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
      <Button type="button" size="sm" variant={result ? 'default' : 'primary'} disabled={showCamera} onClick={run}>
        {result ? t("Check again") : t("Run camera check")}
      </Button>
      {result && !result.ok && !showCamera && (
        <p className="mt-2 text-xs text-text-2">{t("You can still start; recognition may be less accurate until these are fixed.")}</p>
      )}
    </Card>
  )
}
