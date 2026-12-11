import SecondsInput from '../components/shared/SecondsInput'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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
import { ArrowUp, ChevronDown } from 'lucide-react'
import AvatarView from '../components/avatar/AvatarView'
import LiveCaption from '../components/live/LiveCaption'
import { pickCaption } from '../services/liveCaption'
import ConfidenceBar from '../components/shared/ConfidenceBar'
import { CONFIDENCE_BAND_WORD, confidenceBand } from '../utils/confidence'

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
  const stageRef = useRef<HTMLElement>(null)
  const conversationRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const topbarRef = useRef<HTMLDivElement>(null)
  // The stage is one screen tall under the topbar, whose height changes with
  // the window width and Large text, so it is measured rather than guessed.
  useLayoutEffect(() => {
    const bar = topbarRef.current, page = pageRef.current
    if (!bar || !page) return
    const update = () => page.style.setProperty('--live-topbar', `${bar.offsetHeight}px`)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [isReadyToBegin])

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

  const lastSign = [...messages].reverse().find((m) => m.source === 'sign')
  const caption = pickCaption({
    staffTranscript: speech.isListening ? speech.transcript : undefined,
    signerSentence: fingerspelling ? null : signToSpeech.utterance.sentence,
    signerGlosses: fingerspelling ? [] : signToSpeech.utterance.glosses,
    avatarSign: avatar.current >= 0 ? avatar.signs[avatar.current] ?? null : null,
    lastMessage,
  })

  function showConversation() {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    conversationRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    conversationRef.current?.querySelector<HTMLElement>('[role="log"]')?.focus({ preventScroll: true })
  }
  function showStage() {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    stageRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'end' })
  }

  // Floating panels on the stage: paper with the Floating elevation (DESIGN.md).
  const panel = 'rounded-xl2 bg-surface p-4 shadow-lg'

  return (
    <div ref={pageRef} className="mx-auto max-w-[1800px]">
      {/* Sticks flush with the window top: it reaches up over the page's top padding, so nothing shows above it while scrolling. */}
      <div ref={topbarRef} className="sticky -top-5 z-30 -mt-5 bg-sky pt-5 lg:-top-8 lg:-mt-8 lg:pt-8">
      <LiveTopbar onEnd={handleEnd} onExport={developerMode ? exportSession : undefined} recognition={{ running: capture.running,
        starting: capture.loading || capture.countdown !== null, label: recognitionLabel }}>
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
      </LiveTopbar>
      </div>

      {/* The stage: the avatar fills one screen under the topbar, like a
          stream; camera, recognition and the reply float over its edges and
          the hands' space in the middle stays clear. The conversation log is
          below, out of view until someone scrolls or presses its button. */}
      <section ref={stageRef} aria-label={t("Avatar stage")}
        className="relative mt-3 flex flex-col gap-3 overflow-hidden rounded-xl2 border border-border bg-gradient-to-b from-surface-tint to-signal-light p-3 lg:block lg:h-[calc(100dvh-var(--live-topbar,6.5rem)-1.25rem)] lg:min-h-[34rem] lg:p-0">
        <div className="relative h-[24rem] lg:absolute lg:bottom-[8.5rem] lg:top-0 lg:left-[21rem] lg:right-[19rem] lg:h-auto xl:left-[25rem] xl:right-[22rem] 2xl:left-[27rem] 2xl:right-[24rem]">
          <AvatarView size="stage" label={avatar.current >= 0 ? avatar.signs[avatar.current] ?? null : null}
            active={avatar.isPlaying || speech.isListening || avatar.isRendering} onEngine={avatar.bindEngine} />
          {/* Fingerspelled names: no A-Z animations yet, so each letter is shown over the avatar. */}
          {avatar.letter && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-live="polite">
              <span aria-label={t("Fingerspelling {letter}", { letter: avatar.letter.char })}
                className="flex h-24 w-24 items-center justify-center rounded-2xl border-2 border-signal bg-surface/90 font-mono text-6xl font-bold text-signal shadow-lg">
                {avatar.letter.char}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-2 lg:pointer-events-none lg:absolute lg:bottom-4 lg:left-[21rem] lg:right-[19rem] xl:left-[25rem] xl:right-[22rem] 2xl:left-[27rem] 2xl:right-[24rem]">
          <LiveCaption caption={caption} className="pointer-events-auto w-full max-w-[40rem]" />
          <button type="button" onClick={showConversation}
            className="pointer-events-auto inline-flex min-h-10 items-center gap-2 rounded-full bg-surface px-4 text-base font-semibold text-ink shadow-lg transition-colors duration-150 hover:bg-sky">
            <ChevronDown size={18} aria-hidden="true" />
            {t("Conversation")}
            <span className="rounded-full bg-signal px-2 text-sm text-white">{messages.length}</span>
          </button>
        </div>

        {/* Left: the avatar's controls and staff's reply, merged. */}
        <div className="lg:absolute lg:bottom-4 lg:left-4 lg:top-4 lg:flex lg:w-[20rem] lg:flex-col lg:justify-end xl:w-[24rem] 2xl:w-[26rem]">
          <AvatarPanel avatar={avatar} lastMessage={lastSpokenOrPhraseMessage}
            className={`${panel} custom-scrollbar min-h-0 overflow-y-auto`}>
            <QuickPhraseRow conversationType={conversationType} onSelectPhrase={submitPhrase} />
            <ReplyComposer speech={speech} onSubmit={submitSpeech} />
          </AvatarPanel>
        </div>

        {/* Right: recognition above the camera, which sits bottom-right. */}
        <div className="flex flex-col gap-3 lg:absolute lg:bottom-4 lg:right-4 lg:top-4 lg:w-[18rem] lg:justify-end xl:w-[21rem] 2xl:w-[23rem]">
          <section className={`${panel} custom-scrollbar flex min-h-0 flex-col gap-3 overflow-y-auto`} aria-label={t("Sign recognition")}>
            <h2 className="text-lg font-bold text-ink">{t("Sign recognition")}{" "}
              <span className="text-sm font-normal text-text-2">· {recognitionLabel}</span>
            </h2>
            <div className="rounded-lg bg-signal-light px-3 py-2.5">
              {fingerspelling ? (
                <form onSubmit={event => { event.preventDefault(); sendDraft() }}>
                  <label htmlFor="live-fingerspelling-draft" className="sr-only">{t("Fingerspelling draft")}</label>
                  <input id="live-fingerspelling-draft" value={draft} onChange={event => updateDraft(event.currentTarget.value)}
                    autoComplete="off" spellCheck={false} placeholder={t("Letters appear here")}
                    className="w-full rounded-md bg-transparent font-display text-2xl font-extrabold tracking-wide text-ink placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-text-2" />
                </form>
              ) : (
                <p className={`truncate font-display text-2xl font-extrabold tracking-wide ${lastSign ? 'text-ink' : 'text-base font-normal tracking-normal text-text-2'}`}
                  aria-label={lastSign ? t("Last sign: {sign}", { sign: lastSign.text }) : undefined}>
                  {lastSign ? lastSign.text : t("No sign yet")}
                </p>
              )}
              {/* The bar under the printed sign: how sure the model was. */}
              {!fingerspelling && typeof lastSign?.confidence === 'number' ? (
                <>
                  <ConfidenceBar value={lastSign.confidence} />
                  <p className={`text-sm font-semibold ${CONFIDENCE_TEXT[confidenceBand(lastSign.confidence)]}`}>
                    {t(CONFIDENCE_BAND_WORD[confidenceBand(lastSign.confidence)])} · {Math.round(lastSign.confidence)}%
                  </p>
                </>
              ) : (
                <div className="mb-1.5 mt-1 h-[5px] rounded bg-surface" aria-hidden="true" />
              )}
            </div>
            {/* Sign -> speech output belongs with the signer's side. */}
            <div className="[&>div]:justify-start"><SpeakAloudControl synthesis={synthesis} /></div>
            <Button data-sign-capture-control aria-keyshortcuts="Space Escape"
              variant={captureActive ? 'danger-solid' : 'primary'}
              disabled={!captureActive && !canStart}
              onClick={captureActive ? capture.stop : capture.start}
              className="w-full justify-center">
              {capture.loading || capture.countdown !== null ? t("Cancel") : capture.running ? t("Stop recognition") : t("Start recognition")}
            </Button>
            {/* Same place, every state, so nothing jumps while people talk. */}
            <p className="min-h-6 text-base font-medium text-ink" role="status">
              {!feed.enabled ? t("Turn the camera on to start.")
                : !feed.cameraReady ? t("Starting the camera…")
                : !feed.poseDetected ? t("Keep both shoulders in view.")
                : friendlyLiveStatus(capture.status)}
            </p>
            <p className="text-sm text-text-2">
              <kbd className="rounded border border-border bg-sky px-1 py-0.5 font-mono">{t("Space")}</kbd>{" "}{t("start/stop ·")}{" "}
              <kbd className="rounded border border-border bg-sky px-1 py-0.5 font-mono">{t("Esc")}</kbd>{" "}{t("cancel")}
            </p>
            {developerMode && (
              <div className="flex flex-wrap items-center gap-1.5 text-sm text-text-2" role="group" aria-label={t("Recognition start delay")}>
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
            <div className="border-t border-border pt-3">
              <LiveStatusLine feed={feed} server={backend.health} />
            </div>
          </section>
          <div className="shrink-0 overflow-hidden rounded-xl2 shadow-lg ring-4 ring-surface">
            <CameraPanel feed={feed} countdown={capture.countdown} showTiming={developerMode} compact />
          </div>
        </div>
      </section>

      {/* Below the stage: the full conversation. Its card is one screen tall
          under the sticky topbar, so its header stays in view while the log
          scrolls inside it. */}
      <div ref={conversationRef} className="mt-3 scroll-mt-[calc(var(--live-topbar,6.5rem)+0.75rem)]">
        <ConversationTimeline
          className="lg:h-[calc(100dvh-var(--live-topbar,6.5rem)-1.5rem)] lg:min-h-[30rem]"
          messages={messages}
          onCorrect={handleCorrect}
          onReplay={message => synthesis.speak(replayText(message, getSpeechOutputSettings().language))}
          headerActions={
            <Button size="sm" onClick={showStage}>
              <ArrowUp size={16} aria-hidden="true" />{t("Back to the avatar")}
            </Button>
          }
        />
      </div>
    </div>
  )
}

const CONFIDENCE_TEXT = { sure: 'text-success-dark', unsure: 'text-amber-dark', low: 'text-danger-ink' } as const
