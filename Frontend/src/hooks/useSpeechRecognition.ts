import { useEffect, useRef, useState } from 'react'
import type { ISpeechRecognitionService } from '../services/speech/speechRecognitionService'
import { AutoSpeechRecognitionService } from '../services/speech/speechEngine'
import {
  getSpeechOutputSettings, SPEECH_INPUT_TAGS, subscribeSpeechOutputSettings, updateSpeechOutputSettings, type SpeechLanguage,
} from '../services/speech/speechOutputSettings'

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
  const [inputLanguage, setInputLanguageState] = useState<SpeechLanguage>(() => getSpeechOutputSettings().inputLanguage)
  useEffect(() => subscribeSpeechOutputSettings(settings => setInputLanguageState(settings.inputLanguage)), [])

  // Belt-and-suspenders: makes sure an in-progress recognition session is
  // always stopped when the owning component (AvatarPanel) unmounts -
  // whether that's from "End session", navigating away, or anything else -
  // instead of only stopping when the mic button is pressed.
  useEffect(() => {
    return () => {
      serviceRef.current?.stop()
    }
  }, [])

  function start() {
    // Online, on-device or this PC's server, per Live settings › Speech recognition (speechEngine.ts).
    const service = new AutoSpeechRecognitionService(getSpeechOutputSettings().inputLanguage)
    serviceRef.current = service
    setTranscript('')
    setConfidence(null)
    setError(null)
    setIsPaused(false)
    setIsListening(true)
    service.start(
      (update) => { setTranscript(update.text); setConfidence(update.confidence ?? null) },
      (message) => {
        setError(message)
        setIsListening(false)
      },
    )
  }

  function stop() {
    serviceRef.current?.stop()
    setIsListening(false)
    setIsPaused(false)
  }

  // Stops the mic and returns the best text for everything heard, or null to keep the current transcript.
  async function finish(): Promise<{ text: string; confidence: number | null } | null> {
    const service = serviceRef.current
    setIsListening(false)
    setIsPaused(false)
    if (!service?.finish) { service?.stop(); return null }
    setIsFinishing(true)
    try {
      const final = await service.finish()
      if (!final?.text) return null
      setTranscript(final.text)
      setConfidence(final.confidence ?? null)
      return { text: final.text, confidence: final.confidence ?? null }
    } finally {
      setIsFinishing(false)
    }
  }

  function reset() {
    setTranscript('')
    setConfidence(null)
    setError(null)
  }

  // Echo guard for sign -> speech: see ISpeechRecognitionService.pause.
  function pause() {
    serviceRef.current?.pause()
    setIsPaused(true)
  }

  function resume() {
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

  return { isListening, isPaused, isFinishing, transcript, confidence, error, start, stop, finish, reset, pause, resume, inputLanguage, setInputLanguage, engineUsed }
}
