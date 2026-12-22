import { useEffect, useRef, useState } from 'react'
import type { ISpeechRecognitionService } from '../services/speech/speechRecognitionService'
import { AutoSpeechRecognitionService } from '../services/speech/speechEngine'
import { joinWords } from '../services/speech/joinWords'
import {
  getSpeechOutputSettings, SPEECH_INPUT_TAGS, subscribeSpeechOutputSettings, updateSpeechOutputSettings, type SpeechLanguage,
} from '../services/speech/speechOutputSettings'

// Plan F2: a microphone that fails while on (blocked, no network, Whisper missing, server down) tries again this
// often; a try that raises no error for RETRY_SETTLE_MS counts as working again.
export const MIC_RETRY_MS = 5000
export const MIC_RETRY_SETTLE_MS = 3000
// "aborted" only means the mic was stopped (by staff or by SignSync speaking): never a failure.
export const isMicFailure = (message: string | null | undefined) => !!message && !/aborted/i.test(message)

export function useSpeechRecognition() {
  const [isListening, setIsListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  // Measured recognition confidence (0-100) for the current transcript, or null.
  const [confidence, setConfidence] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPaused, setIsPaused] = useState(false)
  // True while the final pass runs after the mic stops (Whisper), so the reply waits for the full text.
  const [isFinishing, setIsFinishing] = useState(false)
  const serviceRef = useRef<ISpeechRecognitionService | null>(null)
  // Plan F2: staff turned the mic on and has not turned it off; a failure pauses it and retries by itself.
  const wanted = useRef(false)
  const paused = useRef(false)
  const transcriptRef = useRef('')
  // Words heard before the last retry, kept in front of what the new run hears.
  const retriedFrom = useRef('')
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // True while the mic is paused by a failure and will try again by itself.
  const [retrying, setRetrying] = useState(false)
  const clearTimers = () => {
    if (retryTimer.current) clearTimeout(retryTimer.current)
    if (settleTimer.current) clearTimeout(settleTimer.current)
    retryTimer.current = settleTimer.current = null
  }
  const [inputLanguage, setInputLanguageState] = useState<SpeechLanguage>(() => getSpeechOutputSettings().inputLanguage)
  useEffect(() => subscribeSpeechOutputSettings(settings => setInputLanguageState(settings.inputLanguage)), [])

  // Belt-and-suspenders: makes sure an in-progress recognition session is
  // always stopped when the owning component (AvatarPanel) unmounts -
  // whether that's from "End session", navigating away, or anything else -
  // instead of only stopping when the mic button is pressed.
  useEffect(() => {
    return () => {
      wanted.current = false
      clearTimers()
      serviceRef.current?.stop()
    }
  }, [])

  const showTranscript = (text: string) => { transcriptRef.current = text; setTranscript(text) }

  // One microphone run. A retry keeps the words heard before the failure in front of the new ones.
  function begin(retry: boolean) {
    // Online, on-device or this PC's server, per Live settings › Speech recognition (speechEngine.ts).
    const service = new AutoSpeechRecognitionService(getSpeechOutputSettings().inputLanguage)
    serviceRef.current = service
    const before = retry ? transcriptRef.current : ''
    retriedFrom.current = before
    let failed = false
    setIsListening(true)
    service.start(
      (update) => {
        showTranscript(joinWords(before, update.text)); setConfidence(update.confidence ?? null)
        if (retry && serviceRef.current === service) { if (settleTimer.current) clearTimeout(settleTimer.current); settleTimer.current = null; setRetrying(false); setError(null) }
      },
      (message) => {
        if (serviceRef.current !== service) return
        failed = true
        setError(message)
        setIsListening(false)
        // Always stopped: the browser engine restarts itself after an "aborted" (another tab took the microphone)
        // and would keep listening behind a microphone that shows as off.
        service.stop()
        if (!wanted.current || !isMicFailure(message)) { clearTimers(); setRetrying(false); return }
        // Pause only the microphone; the rest of Live keeps going. Try again by itself.
        setRetrying(true)
        if (settleTimer.current) clearTimeout(settleTimer.current)
        settleTimer.current = null
        if (retryTimer.current) clearTimeout(retryTimer.current)
        retryTimer.current = setTimeout(() => { retryTimer.current = null; if (wanted.current) begin(true) }, MIC_RETRY_MS)
      },
    )
    if (paused.current) service.pause()
    if (retry) {
      settleTimer.current = setTimeout(() => {
        settleTimer.current = null
        if (!failed && serviceRef.current === service) { setRetrying(false); setError(null) }
      }, MIC_RETRY_SETTLE_MS)
    }
  }

  function start() {
    clearTimers()
    wanted.current = true
    paused.current = false
    showTranscript('')
    setConfidence(null)
    setError(null)
    setRetrying(false)
    setIsPaused(false)
    begin(false)
  }

  // Failed and waiting to try again, or trying and not yet known to work.
  const isRetrying = () => wanted.current && !!(retryTimer.current || settleTimer.current)

  function stop() {
    // Staff turned the mic off: no retry, and a pending failure notice goes with it.
    const wasRetrying = isRetrying()
    wanted.current = false
    clearTimers()
    serviceRef.current?.stop()
    setIsListening(false)
    setIsPaused(false)
    setRetrying(false)
    if (wasRetrying) setError(null)
  }

  // Stops the mic and returns the best text for everything heard, or null to keep the current transcript.
  async function finish(): Promise<{ text: string; confidence: number | null } | null> {
    const service = serviceRef.current
    if (isRetrying()) setError(null)
    wanted.current = false
    clearTimers()
    setRetrying(false)
    setIsListening(false)
    setIsPaused(false)
    if (!service?.finish) { service?.stop(); return null }
    setIsFinishing(true)
    try {
      const final = await service.finish()
      if (!final?.text) return null
      // Whisper's final pass re-reads only this run's audio: words from before a retry stay in front.
      const text = joinWords(retriedFrom.current, final.text)
      showTranscript(text)
      setConfidence(final.confidence ?? null)
      return { text, confidence: final.confidence ?? null }
    } finally {
      setIsFinishing(false)
    }
  }

  function reset() {
    showTranscript('')
    setConfidence(null)
    setError(null)
  }

  // Echo guard for sign -> speech: see ISpeechRecognitionService.pause.
  function pause() {
    paused.current = true
    serviceRef.current?.pause()
    setIsPaused(true)
  }

  function resume() {
    paused.current = false
    serviceRef.current?.resume()
    setIsPaused(false)
  }

  // Microphone language. Applies from the next start; the Live page only
  // offers the switch while the mic is off.
  function setInputLanguage(language: SpeechLanguage) {
    setInputLanguageState(updateSpeechOutputSettings({ inputLanguage: language }).inputLanguage)
  }

  // The engine (and Whisper model) behind the last start's text, saved on the spoken message (plan F3).
  const engineUsed = () => serviceRef.current?.engineUsed?.() ?? null

  // Staff has the mic on: listening, or paused by a failure and trying again. Retries do not flip it.
  const micOn = isListening || retrying

  return { isListening, micOn, isPaused, isFinishing, transcript, confidence, error, start, stop, finish, reset, pause, resume, inputLanguage, setInputLanguage, engineUsed, retrying }
}
