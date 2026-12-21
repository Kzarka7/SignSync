import { useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { enterStageFullscreen } from '../hooks/useStageFullscreen'
import Card from '../components/shared/Card'
import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import DeviceReadinessCard from '../components/session-setup/DeviceReadinessCard'
import SessionDetails from '../components/session-setup/SessionDetails'
import SessionReadyCard from '../components/session-setup/SessionReadyCard'
import CameraCheckCard from '../components/session-setup/CameraCheckCard'
import { useDeviceReadiness } from '../hooks/useDeviceReadiness'
import { useBackendHealth } from '../hooks/useBackendHealth'
import { usePreflightChecks } from '../hooks/usePreflightChecks'
import { anyWarning } from '../services/sessionPreflight'
import { beginBlockOf } from '../components/session-setup/beginBlock'
import { useSessionSetupStore } from '../store/sessionSetupStore'
import { useSessionStore } from '../store/sessionStore'
import { t } from '../i18n'

// Sits between Dashboard and Live Conversation. Its job: confirm devices
// actually work and capture conversation context BEFORE any camera
// detection or speech recognition starts - that only begins once the
// user presses "Begin Conversation" here, on the Live Conversation page.
export default function SessionSetupPage() {
  const navigate = useNavigate()
  const readiness = useDeviceReadiness()
  const { sessionName, setSessionName, beginConversation, cameraCheck, setCameraCheck } =
    useSessionSetupStore()
  const startSession = useSessionStore((s) => s.startSession)

  const backend = useBackendHealth()
  // Plan F1: the sign model, speech to text and the voice warn on Devices but never block Begin.
  const checks = usePreflightChecks(backend.health)

  // The session needs a name before it can begin (owner, 2026-12-15); spaces alone are not a name.
  const nameMissing = sessionName.trim() === ''
  // Plan F1: no Begin without the camera or the server (owner, 2026-12-20).
  const block = beginBlockOf({ camera: readiness.camera, microphone: readiness.microphone, server: backend.health, nameMissing })

  function handleBegin() {
    if (block) return
    // Stamps a fresh session id + start time for this conversation, so
    // the elapsed timer and the eventual History record both start
    // counting from "Begin conversation", not from whenever the app
    // happened to load.
    startSession()
    beginConversation()
    enterStageFullscreen()
    navigate('/live')
  }

  return (
    <Page>
      <PageHeader
        title={t("Session setup")}
        description={t("Name the session, check your devices, then begin.")}
        actions={
          <ol className="flex items-center gap-2 text-base" aria-label={t("Steps")}>
            <li aria-current="step" className="rounded-full bg-signal-light px-4 py-1 font-bold text-signal">{t("1. Setup")}</li>
            <li aria-hidden="true"><ChevronRight className="text-text-2" /></li>
            <li className="font-bold text-text-2">{t("2. Conversation")}</li>
          </ol>
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(20rem,0.75fr)]">
        <section className="flex min-w-0 flex-col gap-4" aria-label={t("Conversation details")}>
          <SessionDetails
            sessionName={sessionName}
            onSessionNameChange={setSessionName}
          />
          <CameraCheckCard result={cameraCheck} onResult={setCameraCheck} cameraBlocked={readiness.camera === 'error'} />
        </section>

        <aside className="flex min-w-0 flex-col gap-4" aria-label={t("Devices and start")}>
          {/* Order of the first version: 1 name, 2 camera check, 3 devices, 4 begin. */}
          <DeviceReadinessCard readiness={readiness} server={backend.health} onRecheckServer={backend.recheck} checks={checks} />
          <SessionReadyCard block={block} warning={anyWarning([checks.model, checks.speech, checks.voice])} onBegin={handleBegin} />
        </aside>
      </div>
    </Page>
  )
}
