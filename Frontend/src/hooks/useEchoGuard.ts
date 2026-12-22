import { useEffect, useRef } from 'react'

// Plan E7, echo guard: an open mic must not transcribe SignSync's own voice. The mic is muted while SignSync speaks
// and for a short tail after, since the voice's end event fires slightly before the audio fully stops.
export const ECHO_GUARD_TAIL_MS = 300

interface GuardedMic { isListening: boolean; pause: () => void; resume: () => void }

export function useEchoGuard(speech: GuardedMic, isSpeaking: boolean) {
  const mic = useRef(speech)
  mic.current = speech
  useEffect(() => {
    if (!speech.isListening) return
    if (isSpeaking) {
      mic.current.pause()
      return
    }
    const timer = setTimeout(() => mic.current.resume(), ECHO_GUARD_TAIL_MS)
    return () => clearTimeout(timer)
  }, [isSpeaking, speech.isListening])
}
