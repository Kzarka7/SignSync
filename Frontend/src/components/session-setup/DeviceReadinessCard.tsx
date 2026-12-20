import { Volume2, Video, Mic, Server, RotateCcw, type LucideIcon } from 'lucide-react'
import Card from '../shared/Card'
import StepCircle from './StepCircle'
import Button from '../shared/Button'
import Badge from '../shared/Badge'
import type { DeviceProblem, DeviceReadiness } from '../../hooks/useDeviceReadiness'
import type { BackendHealth } from '../../hooks/useBackendHealth'
import { t } from '../../i18n'

interface DeviceReadinessCardProps {
  readiness: DeviceReadiness
  // The recognition server (FastAPI /health), polled every 10 s; plan F1 blocks Begin while it is offline.
  server: BackendHealth
  onRecheckServer: () => void
}

// The server's states in the device rows' words.
const SERVER_STATE: Record<BackendHealth, string> = { checking: 'checking', online: 'ready', offline: 'error' }

// Each state has a word and a color that means one thing (DESIGN.md):
// green ready, amber still checking, red blocked, grey not tested yet.
const STATES: Record<string, { label: string; tone: 'ok' | 'med' | 'bad' | 'neutral'; dot: string }> = {
  ready: { label: 'Ready', tone: 'ok', dot: 'bg-success' },
  checking: { label: 'Checking…', tone: 'med', dot: 'bg-amber' },
  warning: { label: 'Limited', tone: 'med', dot: 'bg-amber' },
  error: { label: 'Not working', tone: 'bad', dot: 'bg-danger' },
  idle: { label: 'Not tested', tone: 'neutral', dot: 'bg-text-2' },
}

// What to do next, in plain words, for each reason the check can fail (S7).
const ADVICE: Record<DeviceProblem, string> = {
  denied: 'The browser blocked the camera or microphone. Click the camera icon in the address bar, choose Allow, then press Check again.',
  missing: 'No camera or microphone was found. Plug one in, then press Check again.',
  'in-use': 'Another program is using the camera. Close it (for example Zoom or Teams), then press Check again.',
  unsupported: 'This browser can only use the camera when SignSync is opened on this PC itself. Open http://127.0.0.1:8000 (or the address your team gave you for this PC).',
  unknown: 'The camera or microphone did not start. Check that they are plugged in and allowed, then press Check again.',
}

function DeviceRow({ icon: Icon, name, state }: { icon: LucideIcon; name: string; state: string }) {
  const look = STATES[state] ?? STATES.idle
  return (
    <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-1.5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted text-trust" aria-hidden="true"><Icon size={20} /></span>
      <span className="shrink-0 text-base font-bold text-ink">{t(name)}</span>
      <Badge tone={look.tone} className="ml-auto shrink-0 whitespace-nowrap">
        <span className={`inline-block h-2 w-2 rounded-full ${look.dot}`} aria-hidden="true" />
        {t(look.label)}
      </Badge>
    </div>
  )
}

export default function DeviceReadinessCard({ readiness, server, onRecheckServer }: DeviceReadinessCardProps) {
  const blocked = readiness.camera === 'error' || readiness.microphone === 'error'
  return (
    <Card className="tint-card p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <StepCircle n={3} />
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-ink">{t("Devices")}</h2>
          <p className="text-base text-text-2">{t("SignSync checks these when the page opens.")}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-1 border-t border-border pt-3" aria-live="polite">
        <DeviceRow icon={Video} name="Camera" state={readiness.camera} />
        <DeviceRow icon={Mic} name="Microphone" state={readiness.microphone} />
        <DeviceRow icon={Volume2} name="Speaker" state={readiness.speaker} />
        <DeviceRow icon={Server} name="Server" state={SERVER_STATE[server]} />
      </div>
      {blocked && (
        <div role="alert" className="mt-3 rounded-lg border border-danger-border bg-danger-light px-3 py-3 text-base text-ink">
          <p>{t(ADVICE[readiness.problem ?? 'unknown'])}</p>
          {readiness.problem !== 'unsupported' && (
            <Button size="md" className="mt-3" onClick={readiness.recheckDevices}>
              <RotateCcw size={18} aria-hidden="true" />{t("Check again")}
            </Button>
          )}
        </div>
      )}
      {server === 'offline' && (
        <div role="alert" className="mt-3 rounded-lg border border-danger-border bg-danger-light px-3 py-3 text-base text-ink">
          <p>{t("The SignSync server is not answering. Start the backend on this PC (or check the server address), then press Check again. SignSync also checks again by itself every 10 seconds.")}</p>
          <Button size="md" className="mt-3" onClick={onRecheckServer}>
            <RotateCcw size={18} aria-hidden="true" />{t("Check again")}
          </Button>
        </div>
      )}
      <Button className="mt-3 w-full justify-center" onClick={readiness.testSpeaker}>
        <Volume2 size={18} aria-hidden="true" />{t("Test speaker")}
      </Button>
    </Card>
  )
}
