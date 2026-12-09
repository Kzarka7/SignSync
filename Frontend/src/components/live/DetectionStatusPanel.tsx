import { useDeviceStatus } from '../../hooks/useDeviceStatus'
import { CameraFeedState } from '../../hooks/useCameraFeed'
import { DeviceState } from '../../types/device'
import type { BackendHealth } from '../../hooks/useBackendHealth'
import Card from '../shared/Card'
import StatusPill from '../shared/StatusPill'
import { t } from '../../i18n'

const rows: { key: keyof NonNullable<ReturnType<typeof useDeviceStatus>>; label: string }[] = [
  { key: 'camera', label: 'Camera' },
  { key: 'hands', label: 'Hands' },
  { key: 'lightLevel', label: 'Light' },
  { key: 'microphone', label: 'Microphone' },
  { key: 'speaker', label: 'Speaker' },
  { key: 'ai', label: 'Recognition server' },
]

interface DetectionStatusPanelProps {
  feed: CameraFeedState
  // Sign -> speech output state. Omitted = fall back to the device status.
  speaker?: { supported: boolean; speaking: boolean }
  // Speech-to-text state. Omitted = fall back to the device status.
  microphone?: { listening: boolean; error: boolean }
  // Backend /health polling. Omitted = fall back to the device status.
  server?: BackendHealth
}

export default function DetectionStatusPanel({ feed, speaker, microphone, server }: DetectionStatusPanelProps) {
  const status = useDeviceStatus()

  function stateText(key: string, state: DeviceState) {
    if (key === 'speaker' && speaker?.speaking) return 'speaking'
    if (key === 'microphone' && microphone && state === 'ready') return 'off'
    if (key === 'ai' && server) return server
    if (key === 'speaker' && speaker && !speaker.supported) return 'unsupported'
    return state
  }

  function resolveState(key: string, fallback: DeviceState): DeviceState {
    // Camera itself is only unavailable if disabled or a real camera error
    // occurred - a model-loading failure doesn't affect the camera feed.
    const isCameraUnavailable = !feed.enabled || !!feed.error;
    // Hands/light depend on detection actually running, which also stops
    // if the model failed to load, even though the camera is fine.
    const isDetectionUnavailable = isCameraUnavailable || !!feed.modelError;

    if (isCameraUnavailable && key === 'camera') return 'offline';
    if (isDetectionUnavailable && (key === 'hands' || key === 'face' || key === 'lightLevel')) {
      return 'offline';
    }

    if (key === 'camera') return feed.cameraReady ? 'tracking' : 'warning'
    if (key === 'hands') return feed.handsDetected ? 'tracking' : 'warning'
    if (key === 'lightLevel') return feed.lightLevel
    if (key === 'ai' && server) return server === 'online' ? 'ready' : server === 'offline' ? 'offline' : 'warning'
    if (key === 'microphone' && microphone) return microphone.error ? 'warning' : microphone.listening ? 'listening' : 'ready'
    if (key === 'speaker' && speaker) return !speaker.supported ? 'offline' : speaker.speaking ? 'tracking' : 'ready'

    return fallback
  }

  return (
    <Card>
      <h3 className="text-base uppercase tracking-wide text-text-2 font-semibold mb-2.5">{t("Detection status")}</h3>
      <div className="flex flex-col gap-2.5">
        {status &&
          rows.map(({ key, label }) => {
            const state = resolveState(key, status[key])
            return (
              <div key={key} className="flex items-center py-1.5 font-medium">
                <StatusPill label={t(label)} state={state} />
                <span className="ml-auto text-sm text-text-2 font-normal capitalize">{t(stateText(key, state))}</span>
              </div>
            )
          })}
      </div>
    </Card>
  )
}