import type { CameraFeedState } from '../../hooks/useCameraFeed'
import type { BackendHealth } from '../../hooks/useBackendHealth'
import { t } from '../../i18n'

type Tone = 'ok' | 'wait' | 'warn' | 'bad'
const DOT: Record<Tone, string> = { ok: 'bg-success', wait: 'bg-text-2', warn: 'bg-amber', bad: 'bg-danger' }

// One quiet line under the camera, always in the same place (Clear Window
// Rule). Words say what is happening; "not started" is never shown as a
// failure (finding L3), and nothing pulses (M1).
// True when something needs fixing (a red or amber item); Live shows the
// status card only then. "Off" and "Waiting" are not problems.
export function deviceStatusProblem(feed: CameraFeedState, server: BackendHealth) {
  const cameraOn = feed.enabled && feed.cameraReady && !feed.error
  return !!feed.error || server === 'offline'
    || (cameraOn && (!!feed.modelError || !feed.handsDetected || feed.lightLevel === 'warning'))
}

export default function LiveStatusLine({ feed, server }: { feed: CameraFeedState; server: BackendHealth }) {
  const cameraOn = feed.enabled && feed.cameraReady && !feed.error
  const items: { label: string; value: string; tone: Tone }[] = [
    {
      label: 'Camera',
      value: feed.error ? 'Problem' : !feed.enabled ? 'Off' : !feed.cameraReady ? 'Starting…' : 'On',
      tone: feed.error ? 'bad' : !feed.enabled ? 'wait' : !feed.cameraReady ? 'wait' : 'ok',
    },
    {
      label: 'Hands',
      value: !cameraOn ? 'Waiting for camera' : feed.modelError ? 'Not available' : feed.handsDetected ? 'In view' : 'Not in view',
      tone: !cameraOn ? 'wait' : feed.modelError ? 'bad' : feed.handsDetected ? 'ok' : 'warn',
    },
    {
      label: 'Light',
      value: !cameraOn ? 'Waiting for camera' : feed.lightLevel === 'warning' ? 'Low' : 'Good',
      tone: !cameraOn ? 'wait' : feed.lightLevel === 'warning' ? 'warn' : 'ok',
    },
    {
      label: 'Recognition server',
      value: server === 'online' ? 'Connected' : server === 'offline' ? 'Not responding' : 'Checking…',
      tone: server === 'online' ? 'ok' : server === 'offline' ? 'bad' : 'wait',
    },
  ]
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-text-2" aria-label={t("Device status")}>
      {items.map(item => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[item.tone]}`} aria-hidden="true" />
          <span className="font-semibold text-ink">{t(item.label)}:</span> {t(item.value)}
        </li>
      ))}
    </ul>
  )
}
