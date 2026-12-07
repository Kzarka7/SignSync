import { useEffect, useRef, useState } from 'react'
import { createSpeechRecognitionService, ISpeechRecognitionService } from '../services/speech/speechRecognitionService'

export function useSpeechRecognition() {
  const [isListening, setIsListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isPaused, setIsPaused] = useState(false)
  const serviceRef = useRef<ISpeechRecognitionService | null>(null)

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
    const service = createSpeechRecognitionService()
    serviceRef.current = service
    setTranscript('')
    setError(null)
    setIsPaused(false)
    setIsListening(true)
    service.start(
      (update) => setTranscript(update.text),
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

  return { isListening, isPaused, transcript, error, start, stop, reset, pause, resume }
}
