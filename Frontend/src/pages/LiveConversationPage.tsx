import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useBlocker, useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { useTranslationStream } from '../hooks/useTranslationStream'
import { useContinuousLiveRecognition } from '../hooks/useContinuousLiveRecognition'
import { LIVE_SENTENCE_MODE, LIVE_SINGLE_MODEL, liveLabelFor, liveModelFor } from '../services/landmarks/liveRecognitionPolicy'
import { decoderContextFrom, useSignedUtterance } from '../hooks/useSignedUtterance'
import Button from '../components/shared/Button'
import { isMicFailure, useSpeechRecognition } from '../hooks/useSpeechRecognition'
import { useAvatarRenderer } from '../hooks/useAvatarRenderer'
import { useSessionSetupStore } from '../store/sessionSetupStore'
import { useSessionStore } from '../store/sessionStore'
import { textToLabel } from '../services/signCorrections'
import { saveCorrectionSynced, saveSessionSynced } from '../services/historySync'
import { SavedSession } from '../types/session'
import { completedSession, liveConversation, shouldGuardLeave } from '../services/liveConversation'
import ConfirmDialog from '../components/shared/ConfirmDialog'
import { ConversationMessage } from '../types/message'
import LiveTopbar from '../components/live/LiveTopbar'
import CameraPanel, { CameraNotices, cameraNotices } from '../components/live/CameraPanel'
import StagePanel from '../components/live/StagePanel'
import ConversationTimeline from '../components/live/ConversationTimeline'
import ConversationStats from '../components/live/ConversationStats'
import QuickPhraseRow from '../components/live/QuickPhraseRow'
import AvatarPanel from '../components/live/AvatarPanel'
import ReplyComposer from '../components/live/ReplyComposer'
import SpeakAloudControl from '../components/live/SpeakAloudControl'
import RephraseControl from '../components/live/RephraseControl'
import { replayStates, type ActiveReplay } from '../components/live/LiveControls'
import DiagnosticLog from '../components/live/DiagnosticLog'
import LiveSettingsDialog from '../components/live/LiveSettingsDialog'
import { useLiveCameraSettings } from '../hooks/useLiveCameraSettings'
import type { SpeechLanguage } from '../services/speech/speechOutputSettings'
import { useAppSettings } from '../store/appSettingsStore'
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis'
import { useSignToSpeech } from '../hooks/useSignToSpeech'
import { useBackendHealth } from '../hooks/useBackendHealth'
import { useSlowCamera } from '../hooks/useSlowCamera'
import { SLOW_CAMERA_MESSAGE } from '../services/landmarks/slowCamera'
import { getSpeechOutputSettings } from '../services/speech/speechOutputSettings'
import { CONVERSATION_ONLY_NOTICE, liveExport } from '../services/liveExport'
import { saveLiveRecording } from '../services/liveRecordings'
import { friendlyRecognitionError, micNotice, recognitionPausedNotice } from '../services/landmarks/liveMessages'
import { t } from '../i18n'
import { AlertTriangle, ChevronDown, ChevronUp, Video, VideoOff } from 'lucide-react'
import AvatarView from '../components/avatar/AvatarView'
import { useStageFullscreen } from '../hooks/useStageFullscreen'
import LiveCaption from '../components/live/LiveCaption'
import { CAPTION_HOLD_MS, captionSource, messageSpeech, pickCaption, unspokenStaffMessages, type CaptionReplay } from '../services/liveCaption'
import { readingPhase, liveStatus } from '../services/liveReading'
import SignerCard from '../components/live/SignerCard'

const ECHO_GUARD_TAIL_MS = 300

export default function LiveConversationPage() {
  const navigate = useNavigate()
  const { isReadyToBegin, conversationType, sessionName, cameraCheck, reset: resetSessionSetup } = useSessionSetupStore()
  // Set while the page ends the conversation itself, so its own navigation isn't asked about again.
  const ending = useRef(false)

  useEffect(() => {
    // After the conversation ends, the page is on its way to the Summary or the page the staff picked.
    if (!isReadyToBegin && !ending.current) {
      navigate('/setup', { replace: true })
    }
  }, [isReadyToBegin, navigate])

  const stream = useTranslationStream(true)
  const { messages, endSession, submitFingerspelling, correctMessage, correctGloss, chooseMeaning } = stream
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
  // Signs -> one sentence per utterance, each sign read in context (LIVE_SENTENCE_MODE).
  const utteranceMode = LIVE_SENTENCE_MODE === 'utterance'
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const signed = useSignedUtterance({ speak: synthesis.speak, onFinal: stream.appendSignedUtterance,
    context: () => decoderContextFrom(messagesRef.current) })
  // Staff replying ends the signer's turn first, so the sentence lands before the reply.
  // A spoken reply records the engine that heard it (plan F3); typed replies record none.
  const submitSpeech = (text: string, confidence: number | null, typed: boolean) => {
    signed.end()
    stream.submitSpeech(text, confidence, typed, typed ? null : speech.engineUsed())
  }
  const submitPhrase: typeof stream.submitPhrase = (...args) => { signed.end(); stream.submitPhrase(...args) }
  // Developer mode diagnostic log beside Statistics: off by default, turned on in Live settings.
  const [diagnostics, setDiagnostics] = useState(false)
  const developerModeOn = useAppSettings(state => state.developerMode)
  const diagnosticsOn = diagnostics && developerModeOn
  const capture = useContinuousLiveRecognition((entry, replaces) => {
    if (utteranceMode && !fingerspelling) signed.add(entry, replaces)
    else if (!fingerspelling) {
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
    diagnostics: diagnosticsOn,
  })
  const { feed } = capture
  // Plan C6: processed fps has stayed under about 15 for a few seconds.
  const cameraSlow = useSlowCamera(feed.getLiveTiming, feed.enabled && feed.cameraReady && !feed.error && !feed.modelError && !feed.cameraLost)
  const backend = useBackendHealth()
  const liveError = capture.error ? friendlyRecognitionError(capture.error) : null
  const canStart = feed.cameraReady && feed.poseDetected
  // Plan F2: a run waiting to restart by itself counts as on; its button stops it for good.
  const captureActive = capture.running || capture.loading || capture.countdown !== null || capture.resuming
  // Why Start recognition is greyed out, said under it (not only in a tooltip).
  // Only the camera being off is said under Start recognition; once it is on, nothing.
  const startBlockedReason = !captureActive && !feed.enabled ? t("Turn on the camera to start.") : null
  const speech = useSpeechRecognition()
  const avatar = useAvatarRenderer()
  const developerMode = useAppSettings(state => state.developerMode)
  const elapsedSeconds = useSessionStore(state => state.elapsedSeconds)
  const fullscreen = useStageFullscreen()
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

  // Which half is in view, so the fixed button points to the other one.
  const [atConversation, setAtConversation] = useState(false)
  useEffect(() => {
    const target = conversationRef.current
    if (!target) return
    const observer = new IntersectionObserver(([entry]) => setAtConversation(entry.isIntersecting), { threshold: 0.5 })
    observer.observe(target)
    return () => observer.disconnect()
  }, [isReadyToBegin])

  // One step between the two halves (stage <-> conversation), by mouse
  // wheel, keyboard (Arrow/Page Up and Down) or a touch swipe. A panel or the
  // message log that can still scroll that way, and any text field, gets the
  // input first. From 768 px wide only (the stage layout); below that the
  // page scrolls normally. Every step glides (owner's choice for keys too),
  // unless reduced motion is on.
  useEffect(() => {
    const main = document.getElementById('main-content')
    if (!main) return
    let busyUntil = 0
    const canScrollInside = (start: Element | null, down: boolean) => {
      for (let el = start as HTMLElement | null; el && el !== main; el = el.parentElement) {
        const { overflowY } = getComputedStyle(el)
        if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
          if (down ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true
        }
      }
      return false
    }
    // Returns true when it moved (or would have, but a move is still running).
    const step = (down: boolean, glide: boolean) => {
      const conversation = conversationRef.current, page = pageRef.current
      if (!conversation || !page) return false
      const showingConversation = conversation.getBoundingClientRect().top < window.innerHeight / 2
      const target = down && !showingConversation ? conversation : !down && showingConversation ? page : null
      if (!target) return false
      if (Date.now() < busyUntil) return true
      busyUntil = Date.now() + (glide ? 700 : 150)
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      target.scrollIntoView({ behavior: glide && !reduce ? 'smooth' : 'auto', block: 'start' })
      return true
    }
    const stageLayout = () => window.innerWidth >= 768

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || !stageLayout() || Math.abs(event.deltaY) < 4 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      if (canScrollInside(event.target as Element, event.deltaY > 0)) return
      if (step(event.deltaY > 0, true)) event.preventDefault()
    }

    const KEYS: Record<string, boolean> = { ArrowDown: true, PageDown: true, ArrowUp: false, PageUp: false }
    const onKey = (event: KeyboardEvent) => {
      if (!(event.key in KEYS) || event.altKey || event.ctrlKey || event.metaKey || !stageLayout()) return
      const focus = document.activeElement as HTMLElement | null
      if (focus && (focus.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(focus.tagName) || focus.closest('[role="listbox"],[role="menu"],[role="slider"]'))) return
      const down = KEYS[event.key]
      if (canScrollInside(focus, down)) return
      if (step(down, true)) event.preventDefault()
    }

    // Touch: follow a vertical swipe only when nothing under the finger can
    // scroll that way; a quick flick counts even if it is short.
    let touch: { y: number; t: number; target: Element | null; mode: 'undecided' | 'native' | 'snap' } | null = null
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || !stageLayout()) { touch = null; return }
      touch = { y: event.touches[0].clientY, t: Date.now(), target: event.target as Element, mode: 'undecided' }
    }
    const onTouchMove = (event: TouchEvent) => {
      if (!touch || event.touches.length !== 1) return
      const dy = touch.y - event.touches[0].clientY
      if (touch.mode === 'undecided' && Math.abs(dy) > 8) touch.mode = canScrollInside(touch.target, dy > 0) ? 'native' : 'snap'
      if (touch.mode === 'snap') event.preventDefault()
    }
    const onTouchEnd = (event: TouchEvent) => {
      if (!touch || touch.mode !== 'snap') { touch = null; return }
      const dy = touch.y - (event.changedTouches[0]?.clientY ?? touch.y)
      const velocity = Math.abs(dy) / Math.max(1, Date.now() - touch.t)
      if (Math.abs(dy) > 60 || velocity > 0.11) step(dy > 0, true)
      touch = null
    }

    // A window resize changes the stage height, so the old scroll position can
    // land between the halves. Settle back on the half that was in view (instant).
    let half: 'stage' | 'conversation' = 'stage'
    let resizingUntil = 0
    const remember = () => {
      const conversation = conversationRef.current
      // Skipped mid-glide and while a resize is moving things around.
      if (conversation && Date.now() >= busyUntil && Date.now() >= resizingUntil) half = conversation.getBoundingClientRect().top < window.innerHeight / 2 ? 'conversation' : 'stage'
    }
    let resizeFrame = 0
    const onResize = () => {
      resizingUntil = Date.now() + 300
      cancelAnimationFrame(resizeFrame)
      resizeFrame = requestAnimationFrame(() => {
        if (!stageLayout()) return
        const target = half === 'conversation' ? conversationRef.current : pageRef.current
        target?.scrollIntoView({ behavior: 'auto', block: 'start' })
      })
    }

    main.addEventListener('scroll', remember, { passive: true })
    window.addEventListener('resize', onResize)
    main.addEventListener('wheel', onWheel, { passive: false })
    document.addEventListener('keydown', onKey)
    main.addEventListener('touchstart', onTouchStart, { passive: true })
    main.addEventListener('touchmove', onTouchMove, { passive: false })
    main.addEventListener('touchend', onTouchEnd)
    return () => {
      main.removeEventListener('scroll', remember)
      window.removeEventListener('resize', onResize)
      cancelAnimationFrame(resizeFrame)
      main.removeEventListener('wheel', onWheel)
      document.removeEventListener('keydown', onKey)
      main.removeEventListener('touchstart', onTouchStart)
      main.removeEventListener('touchmove', onTouchMove)
      main.removeEventListener('touchend', onTouchEnd)
    }
  }, [isReadyToBegin])

  // The camera starts off (owner's choice, 2026-12-11): staff turn it on
  // with Start on the camera or "Turn on the camera" in Sign recognition.

  // Recognition stopped (button, Esc, mode switch): say the signs so far
  // instead of waiting out the pause.
  const { flushSigns } = signToSpeech
  const { end: endUtterance, setHandsDown, setSigning } = signed
  useEffect(() => {
    if (!capture.running) { flushSigns(); endUtterance() }
  }, [capture.running, flushSigns, endUtterance])
  // Staff opening the microphone is a turn change too.
  useEffect(() => {
    if (speech.isListening) endUtterance()
  }, [speech.isListening, endUtterance])
  // Hands out of view lets a finished sentence end without waiting out the pause.
  const handsDown = feed.enabled && feed.cameraReady && !feed.handsDetected
  useEffect(() => setHandsDown(handsDown), [handsDown, setHandsDown])
  // While a sign is being made the next one is on its way: the pause waits for it.
  useEffect(() => setSigning(capture.signing), [capture.signing, setSigning])

  // Signs collected for a sentence that has not formed yet, and what the recognizer is doing.
  const building = fingerspelling ? null : (utteranceMode ? signed.utterance : signToSpeech.utterance)
  const pendingGlosses = building && building.sentence === null ? building.glosses : []
  const reading = readingPhase({ running: capture.running, signing: capture.signing, confirming: capture.confirming, pendingSigns: pendingGlosses.length })
  // The subtitle clears CAPTION_HOLD_MS after the last finalized message: re-render then.
  // A replay prints its message on the subtitle again (and says it), until a newer message is finalized.
  const [captionReplay, setCaptionReplay] = useState<CaptionReplay | null>(null)
  const [captionNow, setCaptionNow] = useState(() => Date.now())
  useEffect(() => {
    setCaptionNow(Date.now())
    if (!lastMessage && !captionReplay) return
    const timer = window.setTimeout(() => setCaptionNow(Date.now()), CAPTION_HOLD_MS + 50)
    return () => window.clearTimeout(timer)
  }, [lastMessage, captionReplay])

  // Staff's finalized messages are read aloud too (speech, typed replies, quick phrases);
  // signed sentences are spoken by useSignedUtterance when they form.
  const staffLanguage = speech.inputLanguage
  const heardIds = useRef<Set<string> | null>(null)
  heardIds.current ??= new Set(messages.map(message => message.id))
  const { speak } = synthesis
  useEffect(() => {
    for (const message of unspokenStaffMessages(messages, heardIds.current!)) {
      if (!getSpeechOutputSettings().autoSpeak) continue
      const said = messageSpeech(message, staffLanguage)
      speak(said.text, said.language)
    }
  }, [messages, speak, staffLanguage])

  // Developer mode (plan E1): the top bar's one export. It has this conversation and the latest recognition run, so Live
  // sentences can be replayed without signing them again. Without a run it says that no movement was saved.
  const [exportNotice, setExportNotice] = useState(false)
  useEffect(() => {
    if (!exportNotice) return
    const timer = setTimeout(() => setExportNotice(false), 8000)
    return () => clearTimeout(timer)
  }, [exportNotice])
  function exportLive() {
    const file = liveExport(capture.diagnosticsReport(), messages)
    const url = URL.createObjectURL(new Blob([file.json], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setExportNotice(!file.hasMovement)
  }

  function replayMessage(message: ConversationMessage) {
    const said = messageSpeech(message, staffLanguage)
    synthesis.cancel()
    // Plan F4 (owner, 2026-12-20): a replay follows "Read messages aloud"; muted, it reprints the caption only.
    if (getSpeechOutputSettings().autoSpeak) speak(said.text, said.language)
    setCaptionReplay({ message, at: Date.now() })
  }
  // Live settings overlay. One language for both sides: reading aloud and the microphone (and so quick phrases).
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { mirror } = useLiveCameraSettings()
  function setConversationLanguage(language: SpeechLanguage) {
    synthesis.setLanguage(language)
    speech.setInputLanguage(language)
  }
  function replayAvatar() {
    setActiveReplay('avatar')
    avatar.replay()
    if (lastSpokenOrPhraseMessage) replayMessage(lastSpokenOrPhraseMessage)
  }
  // The two replays take turns (replayStates): the playing one can be stopped, the other waits.
  const [activeReplay, setActiveReplay] = useState<ActiveReplay>(null)
  const replayStarted = useRef(false)
  const replayBusy = avatar.isPlaying || synthesis.isSpeaking
  useEffect(() => {
    if (!activeReplay) { replayStarted.current = false; return }
    if (replayBusy) { replayStarted.current = true; return }
    // Ended (or never started, e.g. no voice): free both buttons.
    const timer = window.setTimeout(() => setActiveReplay(null), replayStarted.current ? 0 : 1500)
    return () => window.clearTimeout(timer)
  }, [activeReplay, replayBusy])
  function stopReplay() {
    avatar.stop()
    synthesis.cancel()
    setActiveReplay(null)
  }
  const replay = replayStates(activeReplay)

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
  function handleCorrect(message: ConversationMessage, correctedLabel: string, glossIndex?: number) {
    // One sign of a signed sentence: saved under that sign's id with what the model said
    // (recognized) and how the sentence decoder read it, then the sentence is rebuilt.
    const gloss = glossIndex === undefined ? undefined : message.glosses?.[glossIndex]
    if (gloss && glossIndex !== undefined) {
      saveCorrectionSynced({
        messageId: gloss.requestId ?? `${message.id}#${glossIndex}`,
        sessionId: useSessionStore.getState().sessionId ?? message.sessionId,
        predictedLabel: gloss.recognized,
        correctedLabel,
        confidence: Math.round(gloss.score * 1000) / 10,
        model: liveModelFor(recognitionMode),
        recognizedAt: message.timestamp,
        correctedAt: new Date().toISOString(),
        utteranceId: message.id, glossIndex,
        reading: gloss.correctedFrom ?? gloss.label,
        decodedBy: gloss.decodedBy,
      })
      correctGloss(message.id, glossIndex, correctedLabel)
      return
    }
    const predictedLabel = textToLabel(message.correctedFrom ?? message.text)
    saveCorrectionSynced({
      messageId: message.id,
      sessionId: useSessionStore.getState().sessionId ?? message.sessionId,
      predictedLabel,
      correctedLabel,
      confidence: typeof message.confidence === 'number' ? message.confidence : null,
      model: liveModelFor(recognitionMode),
      recognizedAt: message.timestamp,
      correctedAt: new Date().toISOString(),
    })
    correctMessage(message.id, correctedLabel)
  }

  // Ends the conversation and saves it to History. Every way out of Live comes here: End conversation,
  // a confirmed leave (sidebar, browser back) and closing or reloading the tab (pagehide).
  function endConversation(): SavedSession {
    ending.current = true
    capture.stop()
    synthesis.cancel()
    endSession()
    useSessionStore.getState().endSession()

    const { sessionId, startedAt, elapsedSeconds } = useSessionStore.getState()
    const now = Date.now()
    const session = completedSession({
      sessionId: sessionId ?? `session-${now}`,
      startedAtMs: startedAt ?? now - elapsedSeconds * 1000,
      endedAtMs: now,
      messages,
      meta: { sessionName, conversationType, cameraCheck },
    })
    saveSessionSynced(session)
    // Developer mode: History exports the same file as the top bar, so the latest run is kept with the session.
    const report = developerMode ? capture.diagnosticsReport() : null
    if (report && report.summary.frameCount > 0) saveLiveRecording(session.id, report).catch(error => console.warn('Recording not kept for History:', error))
    liveConversation.clear()
    resetSessionSetup()
    return session
  }
  const endLatest = useRef(endConversation)
  endLatest.current = endConversation

  function handleEnd() {
    navigate(`/summary/${endConversation().id}`)
  }

  // History needs the session's details even if the tab dies before End (recoverUnsavedConversation).
  useEffect(() => {
    const { sessionId, startedAt } = useSessionStore.getState()
    if (isReadyToBegin && sessionId) liveConversation.describe(sessionId, { sessionName, conversationType, cameraCheck }, startedAt)
  }, [isReadyToBegin, sessionName, conversationType, cameraCheck])

  // Leaving for another page (sidebar, browser back) asks first, like End conversation.
  const leave = useBlocker(({ currentLocation, nextLocation }) => shouldGuardLeave({
    active: isReadyToBegin, ending: ending.current, from: currentLocation.pathname, to: nextLocation.pathname }))

  // Reload or close: the browser asks where it allows it; if the page goes anyway, the conversation is saved.
  useEffect(() => {
    if (!isReadyToBegin) return
    const ask = (event: BeforeUnloadEvent) => {
      if (ending.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    const save = () => { if (!ending.current) endLatest.current() }
    window.addEventListener('beforeunload', ask)
    window.addEventListener('pagehide', save)
    return () => {
      window.removeEventListener('beforeunload', ask)
      window.removeEventListener('pagehide', save)
    }
  }, [isReadyToBegin])

  if (!isReadyToBegin) return null

  const recognitionLabel = liveLabelFor(recognitionMode)

  const lastSign = [...messages].reverse().find((m) => m.source === 'sign')
  const captionFrom = captionSource(lastMessage, captionReplay)
  const caption = pickCaption({
    avatarSign: avatar.current >= 0 ? avatar.signs[avatar.current] ?? null : null,
    lastMessage: captionFrom.message, shownAt: captionFrom.shownAt, now: captionNow,
  })
  const captionStatus = liveStatus({ phase: reading, handsVisible: feed.handsDetected, pendingSigns: pendingGlosses.length,
    staffListening: speech.isListening, staffHearing: !!speech.transcript?.trim() })

  // Warnings that are not about the picture itself, shown with the camera's at the top left.
  const stageNotices = [
    exportNotice ? t(CONVERSATION_ONLY_NOTICE) : null,
    feed.enabled && feed.cameraReady && !feed.error && !feed.modelError && !feed.poseDetected ? t("Keep both shoulders in view.") : null,
    cameraSlow ? t(SLOW_CAMERA_MESSAGE) : null,
    // Plan F2: each broken part says it is paused and, when it is, that it tries again by itself. A lost
    // camera is said once, by the camera's own notice; recognition then restarts by itself when it is back.
    capture.resuming && !feed.error && !feed.modelError ? recognitionPausedNotice(capture.error) : null,
    // "aborted" only means the mic was stopped (by staff or by SignSync speaking): not a problem.
    isMicFailure(speech.error) ? micNotice(speech.error ?? '', speech.retrying) : null,
    backend.health === 'offline' && !capture.running && !capture.resuming ? t("The recognition server is not responding. Start the backend; this message clears by itself once it's up.") : null,
  ].filter((text): text is string => !!text)

  // From the statistics: bring a message into view in the log and flash it.
  function showMessage(id: string) {
    const row = conversationRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`)
    if (!row) return
    row.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' })
    row.focus({ preventScroll: true })
    row.dataset.flash = ''
    window.setTimeout(() => { delete row.dataset.flash }, 1200)
  }

  const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  function showConversation() {
    conversationRef.current?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' })
    conversationRef.current?.querySelector<HTMLElement>('[role="log"]')?.focus({ preventScroll: true })
  }
  function showRecognition() {
    pageRef.current?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' })
    stageRef.current?.querySelector<HTMLElement>('[data-sign-capture-control]')?.focus({ preventScroll: true })
  }

  // Floating panels on the stage: paper with the Floating elevation
  // (DESIGN.md), a little tighter on short screens.
  // Both side columns share one fluid width, so the avatar in between stays
  // centred on the stage at every window size.
  const besideSides = 'md:left-[calc(var(--side)+1.5rem)] md:right-[calc(var(--side)+1.5rem)]'

  return (
    <div ref={pageRef} className="live-page scroll-mt-[var(--main-pad,1.5rem)]">
      {/* Another page from the sidebar or browser back: the same question as End conversation.
          Ending saves to History and goes where the staff was heading; Keep talking stays here. */}
      {settingsOpen && (
        <LiveSettingsDialog synthesis={synthesis} language={synthesis.settings.language} onLanguage={setConversationLanguage}
          languageLocked={speech.isListening} avatarSpeed={avatar.speed} onAvatarSpeed={avatar.setSpeed}
          developerMode={developerMode} diagnostics={diagnosticsOn} onDiagnostics={setDiagnostics}
          recognitionActive={captureActive} onClose={() => setSettingsOpen(false)} />
      )}
      {leave.state === 'blocked' && createPortal(
        <ConfirmDialog title={t("End this conversation?")} confirmLabel={t("End conversation")} cancelLabel={t("Keep talking")}
          onCancel={() => leave.reset()} onConfirm={() => { endConversation(); leave.proceed() }}>
          {t("The conversation is saved to History and recognition stops. You can't continue it afterwards.")}
        </ConfirmDialog>,
        document.body,
      )}
      {/* One switch between the halves. On the stage it waits top-right,
          just under the topbar; when the conversation comes into view it
          glides up to sit on the Statistics card's title strip (one
          ease-in-out move, transform only; no movement under reduced
          motion). Sticky in a zero-height holder, so it stays in place
          while the page scrolls. */}
      <div className="pointer-events-none sticky top-0 z-40 hidden h-0 justify-end pr-3 md:flex">
        <div className="transition-transform duration-500 ease-[cubic-bezier(0.77,0,0.175,1)] motion-reduce:transition-none"
          style={{ transform: `translateY(${atConversation ? '0.75rem' : 'calc(var(--live-topbar, 4rem) + 1.5rem)'})` }}>
          <Button size="sm" onClick={atConversation ? showRecognition : showConversation}
            aria-label={atConversation ? t("Back to sign recognition") : `${t("Conversation")} (${messages.length})`}
            title={atConversation ? t("Back to sign recognition") : t("Conversation")}
            className="pointer-events-auto h-11 min-w-11 justify-center px-0 shadow-lg xl:px-3">
            {atConversation ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
            {/* A word beside the arrow from 1280 px, so first-time staff know what is below. */}
            <span className="hidden xl:inline" aria-hidden="true">{atConversation ? t("Sign recognition") : t("Conversation")}</span>
          </Button>
        </div>
      </div>

      {/* The stage: the avatar fills one screen under the topbar, like a
          stream; camera, recognition and the reply float over its edges and
          the avatar stays centred between them. The conversation log is one
          wheel step below (see the wheel handler above). */}
      <section ref={stageRef} aria-label={t("Avatar stage")} style={{ '--side': 'clamp(11rem, 18vw + 2.5rem, 24rem)' } as CSSProperties}
        className={`live-stage relative flex flex-col gap-3 overflow-hidden ${fullscreen ? '' : 'rounded-xl2'} p-3 md:block md:h-[calc(100dvh-2*var(--main-pad,2rem))] md:min-h-[24rem] md:p-0`}>
        {/* The topbar floats over the stage's top edge like the other panels
            and belongs to the stage: it scrolls away with it when the
            conversation is in view. */}
        <div ref={topbarRef} className="relative z-30 md:absolute md:inset-x-3 md:top-3">
        <LiveTopbar onSettings={() => setSettingsOpen(true)} onEnd={handleEnd} onExport={developerMode ? exportLive : undefined} recognition={{ running: capture.running,
          starting: capture.loading || capture.countdown !== null, label: recognitionLabel }}
        >
          {/* Joint v3 profile: one model, so no Signs / Fingerspelling choice (liveRecognitionPolicy.ts). */}
          {!LIVE_SINGLE_MODEL && <div className="flex" role="group" aria-label={t("Recognition mode")}>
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
          </div>}
        </LiveTopbar>
        </div>
        {/* The avatar's box spans the whole stage, so the 3D camera centres the
            mannequin on it; it starts under the topbar and ends above the
            caption, so the head and hands are never covered. */}
        <div className="relative h-[24rem] md:absolute md:inset-x-0 md:top-[calc(var(--live-topbar,4rem)+0.75rem)] md:bottom-[5.5rem] md:h-auto md:[@media(max-height:700px)]:bottom-[4.5rem]">
          <AvatarView size="stage" label={avatar.current >= 0 ? avatar.signs[avatar.current] ?? null : avatar.letter?.clip ? avatar.letter.char : null}
            active={avatar.isPlaying || speech.isListening || avatar.isRendering} onEngine={avatar.bindEngine} still={captureActive} />
          {/* Fingerspelled names. While the avatar signs a letter (its A-Z clip), a small
              tag at the waist names it and leaves the hands clear; a letter with no
              clip is shown large over the resting avatar instead. */}
          {avatar.letter && (
            <div className={`pointer-events-none absolute inset-0 flex justify-center ${avatar.letter.clip ? 'items-end pb-2' : 'items-center'}`} aria-live="polite">
              <span aria-label={t("Fingerspelling {letter}", { letter: avatar.letter.char })}
                className={`flex items-center justify-center border-2 border-signal bg-surface/90 font-mono font-bold text-signal shadow-lg ${avatar.letter.clip ? 'h-12 w-12 rounded-xl text-3xl' : 'h-24 w-24 rounded-2xl text-6xl'}`}>
                {avatar.letter.char}
              </span>
            </div>
          )}
        </div>

        <div className={`flex justify-center md:absolute md:bottom-3 ${besideSides}`}>
          <LiveCaption caption={caption} status={captionStatus} className="w-full min-w-[15rem] max-w-[44rem] shrink-0" />
        </div>

        {/* Left: notices on top (camera off; device problems, hidden while
            all is well), the avatar's controls and staff's reply at the bottom. */}
        <div className="flex flex-col gap-3 md:absolute md:bottom-3 md:left-3 md:top-[calc(var(--live-topbar,4rem)+1.5rem)] md:w-[var(--side)]">
          {/* Problems only (camera, hands, shoulders, light, microphone, server);
              nothing here while everything works. */}
          {(cameraNotices(feed).length > 0 || stageNotices.length > 0) && (
            <div className="flex shrink-0 flex-col gap-3" aria-live="polite">
              <CameraNotices feed={feed} className="gap-3 [&>li]:shadow-lg" />
              {stageNotices.map(text => (
                <p key={text} role="status" className="flex items-start gap-2 rounded-xl border border-amber/50 bg-amber-light px-3 py-2 text-sm font-medium text-amber-dark shadow-lg">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{text}
                </p>
              ))}
            </div>
          )}
          <AvatarPanel className="md:mt-auto" avatar={avatar} lastMessage={lastSpokenOrPhraseMessage} onReplay={replayAvatar} replayPlaying={replay.avatar.playing} replayLocked={replay.avatar.locked} onStopReplay={stopReplay}
            footer={<ReplyComposer speech={speech} onSubmit={submitSpeech} />}>
            <QuickPhraseRow conversationType={conversationType} language={speech.inputLanguage} onSelectPhrase={submitPhrase} />
          </AvatarPanel>
        </div>

        {/* Right: recognition above the camera, which sits bottom-right. */}
        <div className="flex flex-col gap-3 md:absolute md:bottom-3 md:right-3 md:top-[calc(var(--live-topbar,4rem)+1.5rem)] md:w-[var(--side)] md:justify-end">
          <StagePanel id="recognition" title={t("Sign recognition")} subtitle={<span className="hidden xl:inline">· {recognitionLabel}</span>}
            bodyClassName="flex flex-col gap-3 [@media(max-height:760px)]:gap-2">
            {fingerspelling ? (
              <div className="tint-card rounded-lg px-3 py-2.5">
                <form onSubmit={event => { event.preventDefault(); sendDraft() }}>
                  <label htmlFor="live-fingerspelling-draft" className="sr-only">{t("Fingerspelling draft")}</label>
                  <input id="live-fingerspelling-draft" value={draft} onChange={event => updateDraft(event.currentTarget.value)}
                    autoComplete="off" spellCheck={false} placeholder={t("Letters appear here")}
                    className="w-full rounded-md bg-transparent font-display text-2xl font-extrabold tracking-wide text-ink placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-text-2" />
                </form>
                <div className="mb-1.5 mt-1 h-[5px] rounded bg-surface" aria-hidden="true" />
              </div>
            ) : <SignerCard phase={reading} lastSign={lastSign} pendingGlosses={pendingGlosses} />}
            {/* Sign -> speech output belongs with the signer's side. */}
            {/* Replays the signer's last sentence; Avatar and reply's replay is staff's side. */}
            <SpeakAloudControl synthesis={synthesis} canReplay={!!lastSign} playing={replay.signer.playing} locked={replay.signer.locked}
              onStop={stopReplay} onReplay={() => { if (lastSign) { setActiveReplay('signer'); replayMessage(lastSign) } }}
              beside={<RephraseControl message={lastSign} onChoose={meaning => { if (lastSign) chooseMeaning(lastSign.id, meaning) }} />} />
            {/* The camera is turned on and off here only; Start recognition sits right under it. */}
            <Button variant="primary-ghost" onClick={feed.toggleCamera} disabled={feed.enabled && captureActive}
              aria-label={feed.enabled ? t("Turn off the camera") : t("Turn on the camera")}
              className="w-full justify-center">
              {feed.enabled ? <VideoOff size={16} aria-hidden="true" /> : <Video size={16} aria-hidden="true" />}
              {/* Full words from 1280 px; below that the short form keeps the button on one line. */}
              <span className="hidden xl:inline">{feed.enabled ? t("Turn off the camera") : t("Turn on the camera")}</span>
              <span className="xl:hidden">{feed.enabled ? t("Stop camera") : t("Start camera")}</span>
            </Button>
            <Button data-sign-capture-control aria-keyshortcuts="Space Escape"
              variant={captureActive ? 'danger-solid' : 'primary'}
              disabled={!captureActive && !canStart}
              aria-describedby={startBlockedReason ? 'start-blocked-reason' : undefined}
              onClick={captureActive ? capture.stop : capture.start}
              className="w-full justify-center disabled:border-border disabled:bg-muted disabled:text-text-2 disabled:opacity-100">
              {capture.resuming ? t("Stop recognition") : capture.loading || capture.countdown !== null ? t("Cancel") : capture.running ? t("Stop recognition") : t("Start recognition")}
            </Button>
            {startBlockedReason && <p id="start-blocked-reason" className="-mt-1 text-sm text-text-2">{startBlockedReason}</p>}
            {liveError && !capture.resuming && (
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
          </StagePanel>
          {/* The camera appears only while it is on: it grows up from the
              bottom and pushes Sign recognition up with it (rows 0fr -> 1fr). */}
          <div aria-hidden={!feed.enabled}
            className={`grid shrink-0 transition-[grid-template-rows,opacity,transform,margin] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
              feed.enabled ? 'grid-rows-[1fr] translate-y-0 opacity-100' : '-mt-3 grid-rows-[0fr] translate-y-6 opacity-0'}`}>
            {/* Padding inside the clip leaves room for the camera's shadow. */}
            <div className={`-mx-4 min-h-0 overflow-hidden px-4 ${feed.enabled ? '-mb-4 pb-4' : ''}`}>
              <section aria-label={t("Camera")} className="relative overflow-hidden rounded-xl border border-border shadow-lg">
                {feed.personTooFar && (
                  <p role="status" className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-ink/80 px-3 py-1 text-sm font-semibold text-white">
                    {t("Move closer to the camera")}
                  </p>
                )}
                <CameraPanel feed={feed} countdown={capture.countdown} showTiming={developerMode} compact showGuide={false} showNotices={false} showControls={false} mirror={mirror} />
              </section>
            </div>
          </div>
        </div>
      </section>

      {/* Below the stage: the full conversation, one wheel step
          away. Its card is one screen tall under the sticky topbar, so
          its header stays in view while the log scrolls inside it. */}
      <div ref={conversationRef} className={`mt-[var(--main-pad,1.5rem)] grid scroll-mt-[var(--main-pad,1.5rem)] gap-3 md:h-[calc(100dvh-2*var(--main-pad,1.5rem))] md:min-h-[20rem] ${diagnosticsOn ? 'lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)] xl:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)_minmax(18rem,1fr)]' : 'lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]'}`}>
        <ConversationTimeline
          className="min-h-[20rem] md:h-full"
          messages={messages}
          onCorrect={handleCorrect}
          onChooseMeaning={(message, meaning) => chooseMeaning(message.id, meaning)}
          onReplay={synthesis.settings.autoSpeak ? replayMessage : undefined}
        />
        {/* Beside the log from 1024 px; under 768 px it follows the log; in between it is left out (the conversation keeps one screen). */}
        <ConversationStats messages={messages} elapsedSeconds={elapsedSeconds}
          onShowMessage={showMessage} className="md:max-lg:hidden lg:h-full" />
        {/* Developer mode: the recognizer's decisions, right of Statistics (Live settings turns it on). */}
        {diagnosticsOn && <DiagnosticLog lines={capture.diagnosticLog} running={capture.running} className="min-h-[20rem] lg:col-span-2 xl:col-span-1 md:h-full" />}
      </div>

    </div>
  )
}

