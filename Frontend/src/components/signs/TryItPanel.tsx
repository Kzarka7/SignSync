import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, XCircle } from 'lucide-react'
import CameraPanel from '../live/CameraPanel'
import Button from '../shared/Button'
import { useContinuousLiveRecognition } from '../../hooks/useContinuousLiveRecognition'
import { friendlyLiveStatus, friendlyRecognitionError } from '../../services/landmarks/liveMessages'
import { t } from '../../i18n'

// Practice one sign with the live model: pass when the target is
// recognized within TRY_WINDOW_MS after recognition starts.
export const TRY_WINDOW_MS = 8000

type Result = { state: 'idle' } | { state: 'trying' } | { state: 'passed' } | { state: 'missed'; seen: string[] }

export default function TryItPanel({ target, mode, onResult }: {
  target: string
  mode: 'signs' | 'fingerspelling'
  onResult: (passed: boolean) => void
}) {
  const [result, setResult] = useState<Result>({ state: 'idle' })
  const seen = useRef<string[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const finished = useRef(false)
  const onResultRef = useRef(onResult)
  onResultRef.current = onResult

  const capture = useContinuousLiveRecognition(entry => {
    if (finished.current) return
    seen.current = [...seen.current, entry.label].slice(-3)
    if (entry.label === target) finish(true)
  }, { mode })
  const captureRef = useRef(capture)
  captureRef.current = capture

  function finish(passed: boolean) {
    if (finished.current) return
    finished.current = true
    if (timer.current) clearTimeout(timer.current)
    captureRef.current.stop()
    setResult(passed ? { state: 'passed' } : { state: 'missed', seen: seen.current })
    onResultRef.current(passed)
  }

  // The 8-second window starts when recognition is actually running.
  useEffect(() => {
    if (!capture.running || finished.current) return
    timer.current = setTimeout(() => finish(false), TRY_WINDOW_MS)
    return () => { if (timer.current) clearTimeout(timer.current) }
  }, [capture.running])

  // A new target resets the attempt.
  useEffect(() => {
    captureRef.current.stop()
    finished.current = false
    seen.current = []
    setResult({ state: 'idle' })
  }, [target, mode])

  function start() {
    finished.current = false
    seen.current = []
    setResult({ state: 'trying' })
    void capture.start()
  }

  const { feed } = capture
  const ready = feed.cameraReady && feed.poseDetected
  const busy = capture.running || capture.loading || capture.countdown !== null
  const error = capture.error ? friendlyRecognitionError(capture.error) : null
  const pretty = (label: string) => label.replace(/_/g, ' ')

  return (
    <section aria-label={t('Try signing {sign}', { sign: pretty(target) })} className="space-y-3">
      <CameraPanel feed={feed} countdown={capture.countdown} />
      {!feed.enabled && <p className="text-base text-text-2">{t("Turn the camera on above, then press Start.")}</p>}
      {feed.enabled && feed.cameraReady && !feed.poseDetected && <p className="text-base text-text-2">{t("Keep both shoulders in view.")}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {busy
          ? <Button type="button" variant="danger-solid" onClick={capture.stop}>{t("Stop")}</Button>
          : <Button type="button" variant="primary" disabled={!ready} onClick={start}>
              {result.state === 'idle' || result.state === 'trying' ? t('Start, then sign {sign}', { sign: pretty(target) }) : t("Try again")}
            </Button>}
        <span role="status" className="text-base text-text-2">
          {capture.loading ? t("Loading model…") : capture.running ? friendlyLiveStatus(capture.status) + ' ' + t('You have {n} seconds.', { n: TRY_WINDOW_MS / 1000 }) : ''}
        </span>
      </div>
      {result.state === 'passed' && (
        <p role="alert" className="flex items-center gap-2 rounded-lg bg-success-light px-3 py-2 text-base font-semibold text-success-dark">
          <CheckCircle2 size={18} aria-hidden="true" />{" "}{t('Recognized {sign}. Well done!', { sign: pretty(target) })}
        </p>
      )}
      {result.state === 'missed' && (
        <p role="alert" className="flex items-center gap-2 rounded-lg bg-amber-light px-3 py-2 text-base text-amber-dark">
          <XCircle size={18} aria-hidden="true" />
          {t("Not recognized yet.")}{result.seen.length > 0 ? ' ' + t('The model saw: {signs}.', { signs: result.seen.map(pretty).join(', ') }) : ' ' + t('No sign was recognized.')}{" "}{t("Try again.")}
        </p>
      )}
      {error && <p role="alert" className="text-base text-danger" title={error.detail}>{error.message}</p>}
    </section>
  )
}
