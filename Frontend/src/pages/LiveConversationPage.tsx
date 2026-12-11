import SecondsInput from '../components/shared/SecondsInput'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslationStream } from '../hooks/useTranslationStream'
import { useContinuousLiveRecognition } from '../hooks/useContinuousLiveRecognition'
import { LIVE_CONVERSATION_LABEL, LIVE_CONVERSATION_MODEL, LIVE_FINGERSPELLING_LABEL, LIVE_FINGERSPELLING_MODEL } from '../services/landmarks/liveRecognitionPolicy'
import Button from '../components/shared/Button'
import { useSpeechRecognition } from '../hooks/useSpeechRecognition'
import { useAvatarRenderer } from '../hooks/useAvatarRenderer'
import { useSessionSetupStore } from '../store/sessionSetupStore'
import { useSessionStore } from '../store/sessionStore'
import { textToLabel } from '../services/signCorrections'
import { saveCorrectionSynced, saveSessionSynced } from '../services/historySync'
import { SavedSession } from '../types/session'
import { ConversationMessage } from '../types/message'
import LiveTopbar from '../components/live/LiveTopbar'
import CameraPanel from '../components/live/CameraPanel'
import ConversationTimeline from '../components/live/ConversationTimeline'
import QuickPhraseRow from '../components/live/QuickPhraseRow'
import AvatarPanel from '../components/live/AvatarPanel'
import ReplyComposer from '../components/live/ReplyComposer'
import SpeakAloudControl from '../components/live/SpeakAloudControl'
import LiveStatusLine from '../components/live/LiveStatusLine'
import { useAppSettings } from '../store/appSettingsStore'
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis'
import { useSignToSpeech } from '../hooks/useSignToSpeech'
import { useBackendHealth } from '../hooks/useBackendHealth'
import { replayText } from '../services/speech/replayText'
import { getSpeechOutputSettings } from '../services/speech/speechOutputSettings'
import { friendlyLiveStatus, friendlyRecognitionError } from '../services/landmarks/liveMessages'
import { t } from '../i18n'

const ECHO_GUARD_TAIL_MS = 300

export default function LiveConversationPage() {
  const navigate = useNavigate()
  const { isReadyToBegin, conversationType, sessionName, cameraCheck, reset: resetSessionSetup } = useSessionSetupStore()
  
  useEffect(() => {
    if (!isReadyToBegin) {
      navigate('/setup', { replace: true })
    }
  }, [isReadyToBegin, navigate])

  const stream = useTranslationStream(true)
  const { messages, endSession, exportSession, submitSpeech, submitPhrase, submitFingerspelling, correctMessage } = stream
  const [recognitionMode, setRecognitionMode] = useState<'signs' | 'fingerspelling'>('signs')
  const [draft, setDraft] = useState('')
  const currentDraft = useRef<{ text: string; letterScores: number[] }>({ text: '', letterScores: [] })
  function updateDraft(text: string, letterScores = currentDraft.current.letterScores) {
    currentDraft.current = { text, letterScores: text.trim() ? letterScores : [] }
    setDraft(text)
  }
  // Sign -> speech: confirmed signs are grouped into a sentence and read
  // aloud (English by default, Filipino from the Playback panel/Settings).
  const synthesis = useSpeechSynthesis()
  const signToSpeech = useSignToSpeech(synthesis.speak)
  function sendDraft() {
    const { text, letterScores } = currentDraft.current
    if (submitFingerspelling(text, letterScores)) {
      signToSpeech.speakFingerspelled(text)
      updateDraft('')
    }
  }
  const fingerspelling = recognitionMode === 'fingerspelling'
  const lastMessage = messages[messages.length - 1]
  const lastSpokenOrPhraseMessage = [...messages].reverse().find((m) => m.source === 'speech' || m.source === 'phrase')
  const capture = useContinuousLiveRecognition((entry, replaces) => {
    if (!fingerspelling) {
      stream.appendConfirmedSign(entry, replaces)
      if (replaces && entry.composedFrom) signToSpeech.replaceSign(entry.composedFrom.map(part => part.label), entry.label)
      else signToSpeech.addSign(entry.label)
    }
    else if (/^[A-Z]$/.test(entry.label)) {
      const { text, letterScores } = currentDraft.current
      updateDraft(text + entry.label, [...letterScores, entry.score])
    }
  }, {
    mode: recognitionMode,
    onWordBoundary: sendDraft,
  })
  const { feed } = capture
  const backend = useBackendHealth()
  const liveError = capture.error ? friendlyRecognitionError(capture.error) : null
  const canStart = feed.cameraReady && feed.poseDetected
  const captureActive = capture.running || capture.loading || capture.countdown !== null
  const speech = useSpeechRecognition()
  const avatar = useAvatarRenderer()
  const developerMode = useAppSettings(state => state.developerMode)

  // Setup already checked the camera, so Live turns it on by itself: one
  // Start (recognition) instead of two in different places (finding L2).
  const cameraAutoStarted = useRef(false)
  useEffect(() => {
    if (!isReadyToBegin || cameraAutoStarted.current) return
    cameraAutoStarted.current = true
    if (!feed.enabled) feed.toggleCamera()
  }, [isReadyToBegin, feed])

  // Recognition stopped (button, Esc, mode switch): say the signs so far
  // instead of waiting out the pause.
  const { flushSigns } = signToSpeech
  useEffect(() => {
    if (!capture.running) flushSigns()
  }, [capture.running, flushSigns])

  // Echo guard: an open mic must not transcribe SignSync's own voice. The
  // mic is muted while speaking and for a short tail after, since the
  // engine's end event fires slightly before the audio fully stops.
  const speechRef = useRef(speech)
  speechRef.current = speech
  useEffect(() => {
    if (!speech.isListening) return
    if (synthesis.isSpeaking) {
      speechRef.current.pause()
      return
    }
    const timer = setTimeout(() => speechRef.current.resume(), ECHO_GUARD_TAIL_MS)
    return () => clearTimeout(timer)
  }, [synthesis.isSpeaking, speech.isListening])

  // Tap-to-correct on a recognized sign: fix the caption now and keep the
  // model's guess next to the real sign for later dataset review.
  function handleCorrect(message: ConversationMessage, correctedLabel: string) {
    const predictedLabel = textToLabel(message.correctedFrom ?? message.text)
    saveCorrectionSynced({
      messageId: message.id,
      sessionId: useSessionStore.getState().sessionId ?? message.sessionId,
      predictedLabel,
      correctedLabel,
      confidence: typeof message.confidence === 'number' ? message.confidence : null,
      model: recognitionMode === 'fingerspelling' ? LIVE_FINGERSPELLING_MODEL : LIVE_CONVERSATION_MODEL,
      recognizedAt: message.timestamp,
      correctedAt: new Date().toISOString(),
    })
    correctMessage(message.id, correctedLabel)
  }

  function handleEnd() {
    capture.stop()
    synthesis.cancel()
    endSession()

    const { sessionId, startedAt, elapsedSeconds } = useSessionStore.getState()
    const now = Date.now()
    const startedAtMs = startedAt ?? now - elapsedSeconds * 1000
    const confidences = messages
      .map((m) => m.confidence)
      .filter((c): c is number => typeof c === 'number')
    const avgConfidence =
      confidences.length > 0
        ? Math.round(confidences.reduce((sum, c) => sum + c, 0) / confidences.length)
        : null

    const completedSession: SavedSession = {
      id: sessionId ?? `session-${now}`,
      sessionName: sessionName.trim() || 'Untitled session',
      conversationType,
      startedAt: new Date(startedAtMs).toISOString(),
      endedAt: new Date(now).toISOString(),
      durationSeconds: elapsedSeconds,
      messages,
      phrasesUsed: messages.filter((m) => m.source === 'phrase').map((m) => m.text),
      avgConfidence,
      cameraCheck,
    }
    saveSessionSynced(completedSession)

    resetSessionSetup() 
    navigate(`/summary/${completedSession.id}`)
  }

  if (!isReadyToBegin) return null

  const recognitionLabel = fingerspelling ? LIVE_FINGERSPELLING_LABEL : LIVE_CONVERSATION_LABEL

  return (
    <div className="mx-auto max-w-[1800px]">
      <LiveTopbar onEnd={handleEnd} onExport={developerMode ? exportSession : undefined} recognition={{ running: capture.running,
        starting: capture.loading || capture.countdown !== null, label: recognitionLabel }} />

      {/* Two columns from 1024 px (L5): the signer's side (camera, recognition,
          avatar) and the conversation, which is the tallest area and stays
          in view (Clear Window Rule, L1). */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* From 1536 px the avatar sits beside the camera, so the signer sees both. */}
        <div className="flex min-w-0 flex-col gap-4 2xl:grid 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] 2xl:items-start">
          <div className="flex min-w-0 flex-col gap-4">
          <CameraPanel
            feed={feed}
            countdown={capture.countdown}
            showTiming={developerMode}
            topRightContent={fingerspelling && draft.length > 0 && <form className="relative max-w-full rounded-lg bg-black/80 text-base font-semibold" onSubmit={event => {
              event.preventDefault()
              sendDraft()
            }}>
              <span aria-hidden="true" className="invisible block min-h-10 overflow-hidden whitespace-pre px-2.5">{draft}</span>
              <input aria-label={t("Fingerspelling draft")} value={draft} onChange={event => updateDraft(event.currentTarget.value)}
                autoComplete="off" spellCheck={false}
                className="absolute inset-0 w-full rounded-lg bg-transparent px-2.5 text-right text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-signal" />
            </form>}
          />
          <section className="flex flex-col gap-3 rounded-xl2 border border-border bg-surface p-4 sm:p-5" aria-label={t("Sign recognition")}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-ink">{t("Sign recognition")}{" "}
                <span className="text-sm font-normal text-text-2">· {recognitionLabel}</span>
              </h2>
              <div className="flex" role="group" aria-label={t("Recognition mode")}>
                {(['signs', 'fingerspelling'] as const).map((mode, index) => <Button key={mode} size="sm"
                  aria-pressed={recognitionMode === mode}
                  variant={recognitionMode === mode ? 'primary-ghost' : 'default'}
                  className={`relative ${index === 0 ? 'rounded-r-none' : '-ml-px rounded-l-none'}`}
                  onClick={() => {
                    if (recognitionMode === mode) return
                    if (captureActive) capture.stop()
                    setRecognitionMode(mode)
                  }}>
                  {mode === 'signs' ? t("Signs") : t("Fingerspelling")}
                </Button>)}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button data-sign-capture-control aria-keyshortcuts="Space Escape" size="lg"
                variant={captureActive ? 'danger-solid' : 'primary'}
                disabled={!captureActive && !canStart}
                onClick={captureActive ? capture.stop : capture.start}
                className="min-w-[12rem] justify-center">
                {capture.loading || capture.countdown !== null ? t("Cancel") : capture.running ? t("Stop recognition") : t("Start recognition")}
              </Button>
              {/* Same place, every state, so nothing jumps while people talk. */}
              <p className="min-h-6 min-w-0 flex-1 text-base font-medium text-ink" role="status">
                {!feed.enabled ? t("Turn the camera on to start.")
                  : !feed.cameraReady ? t("Starting the camera…")
                  : !feed.poseDetected ? t("Keep both shoulders in view.")
                  : friendlyLiveStatus(capture.status)}
              </p>
            </div>
            <p className="text-sm text-text-2">
              <kbd className="rounded border border-border bg-sky px-1 py-0.5 font-mono">{t("Space")}</kbd>{" "}{t("start/stop ·")}{" "}
              <kbd className="rounded border border-border bg-sky px-1 py-0.5 font-mono">{t("Esc")}</kbd>{" "}{t("cancel")}
            </p>
            {developerMode && (
              <div className="flex items-center gap-1.5 text-sm text-text-2" role="group" aria-label={t("Recognition start delay")}>
                <span>{t("Delay:")}</span>
                <SecondsInput label={t("Recognition start delay (seconds)")} value={capture.countdownSeconds}
                  disabled={captureActive} onChange={capture.setCountdownSeconds} />
                <span>{t("seconds (0 = none)")}</span>
              </div>
            )}
            {backend.health === 'offline' && !capture.running && (
              <p role="status" className="rounded-lg bg-amber-light px-3 py-2 text-base text-amber-dark">
                {t("The recognition server is not responding. Start the backend; this message clears by itself once it's up.")}
              </p>
            )}
            {liveError && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-danger-light px-3 py-2">
                <p className="text-base text-danger-ink" title={liveError.detail}>{liveError.message}</p>
                {!captureActive && (
                  <Button size="sm" variant="danger" disabled={!canStart}
                    onClick={() => { backend.recheck(); void capture.start() }}>
                    {t("Try again")}
                  </Button>
                )}
              </div>
            )}
            {!fingerspelling && signToSpeech.utterance.glosses.length > 0 && (
              <div className="rounded-lg bg-sky px-3 py-2" aria-live="polite" aria-label={t("Signed sentence")}>
                <p className="text-sm text-text-2">
                  {t("Signed:")} <span className="font-mono">{signToSpeech.utterance.glosses.join(' ').replace(/_/g, ' ')}</span>
                </p>
                <p className={`mt-0.5 text-lg ${signToSpeech.utterance.sentence ? 'font-semibold text-ink' : 'text-text-2'}`}>
                  {signToSpeech.utterance.sentence ?? t("Building the sentence when you pause…")}
                </p>
              </div>
            )}
            <div className="border-t border-border pt-3">
              <LiveStatusLine feed={feed} server={backend.health} />
            </div>
          </section>
          </div>
          <AvatarPanel speech={speech} avatar={avatar} lastMessage={lastSpokenOrPhraseMessage} />
        </div>

        <ConversationTimeline
          className="lg:sticky lg:top-4 lg:h-[calc(100dvh-9.5rem)] lg:min-h-[30rem]"
          messages={messages}
          onCorrect={handleCorrect}
          onReplay={message => synthesis.speak(replayText(message, getSpeechOutputSettings().language))}
          headerActions={<SpeakAloudControl synthesis={synthesis} />}
          footer={
            <div className="flex flex-col gap-3">
              <QuickPhraseRow conversationType={conversationType} onSelectPhrase={submitPhrase} />
              <ReplyComposer speech={speech} onSubmit={submitSpeech} />
            </div>
          }
        />
      </div>
    </div>
  )
}
