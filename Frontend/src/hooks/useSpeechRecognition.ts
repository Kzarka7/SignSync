import { useEffect, useRef, useState } from 'react'
import { createSpeechRecognitionService, ISpeechRecognitionService } from '../services/speech/speechRecognitionService'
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
    const service = createSpeechRecognitionService(SPEECH_INPUT_TAGS[getSpeechOutputSettings().inputLanguage])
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

  function reset() {
    setTranscript('')
    setConfidence(null)
    setError(null)
  }

  // A reply was sent while the microphone stays on: start the next one empty.
  function clearHeard() {
    serviceRef.current?.clear()
    reset()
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

  return { isListening, isPaused, transcript, confidence, error, start, stop, reset, clearHeard, pause, resume, inputLanguage, setInputLanguage }
}
