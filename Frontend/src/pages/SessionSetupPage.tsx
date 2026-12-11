import { useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import Card from '../components/shared/Card'
import PageHeader from '../components/layout/PageHeader'
import ConversationTypeSelector from '../components/session-setup/ConversationTypeSelector'
import DeviceReadinessCard from '../components/session-setup/DeviceReadinessCard'
import SessionDetails from '../components/session-setup/SessionDetails'
import SessionReadyCard from '../components/session-setup/SessionReadyCard'
import CameraCheckCard from '../components/session-setup/CameraCheckCard'
import { useDeviceReadiness } from '../hooks/useDeviceReadiness'
import { useSessionSetupStore } from '../store/sessionSetupStore'
import { useSessionStore } from '../store/sessionStore'
import { CONVERSATION_TYPE_LABELS } from '../types/conversation'
import { locale, t } from '../i18n'

// Sits between Dashboard and Live Conversation. Its job: confirm devices
// actually work and capture conversation context BEFORE any camera
// detection or speech recognition starts - that only begins once the
// user presses "Begin Conversation" here, on the Live Conversation page.
export default function SessionSetupPage() {
  const navigate = useNavigate()
  const readiness = useDeviceReadiness()
  const { conversationType, setConversationType, sessionName, setSessionName, beginConversation, cameraCheck, setCameraCheck } =
    useSessionSetupStore()
  const startSession = useSessionStore((s) => s.startSession)

  const devicesBlocked = readiness.camera === 'error' || readiness.microphone === 'error'
  const devicesChecking = readiness.camera === 'checking' || readiness.microphone === 'checking'

  // A name nobody typed still tells sessions apart in History: the setting
  // and the time the conversation begins, e.g. "Medical · 9:48 PM" (S5).
  const defaultName = (at: Date) =>
    `${t(CONVERSATION_TYPE_LABELS[conversationType])} · ${at.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })}`

  function handleBegin() {
    // Stamps a fresh session id + start time for this conversation, so
    // the elapsed timer and the eventual History record both start
    // counting from "Begin conversation", not from whenever the app
    // happened to load.
    if (!sessionName.trim()) setSessionName(defaultName(new Date()))
    startSession()
    beginConversation()
    navigate('/live')
  }

  return (
    <div className="mx-auto max-w-[1440px] px-3 py-4 sm:px-5 sm:py-6 lg:px-7">
      <PageHeader
        title={t("Session setup")}
        description={t("Choose the setting, check your devices, then begin.")}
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
          <Card className="p-4 shadow-sm sm:p-5">
            <h2 className="text-xl font-bold text-ink">{t("Setting")}</h2>
            <p className="mb-4 mt-1 text-base text-text-2">{t("Where this conversation takes place. It decides which quick phrases are offered.")}</p>
            <ConversationTypeSelector value={conversationType} onChange={setConversationType} />
          </Card>
          <SessionDetails
            sessionName={sessionName}
            onSessionNameChange={setSessionName}
            defaultName={defaultName(new Date())}
          />
          {readiness.camera !== 'error' && <CameraCheckCard result={cameraCheck} onResult={setCameraCheck} />}
        </section>

        <aside className="flex min-w-0 flex-col gap-4" aria-label={t("Devices and start")}>
          <SessionReadyCard devicesBlocked={devicesBlocked} devicesChecking={devicesChecking} onBegin={handleBegin} />
          <DeviceReadinessCard readiness={readiness} />
        </aside>
      </div>
    </div>
  )
}
