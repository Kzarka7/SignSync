import { useCallback, useEffect, useRef, useState } from 'react'
import { getSpeechSynthesisService } from '../services/speech/speechSynthesisService'
import { pickVoice, SPEECH_LANG_TAGS, voicesForLanguage } from '../services/speech/speechVoices'
import { speakableNumbers } from '../services/speech/numberDigits'
import {
  getSpeechOutputSettings, SpeechLanguage, SpeechRate, subscribeSpeechOutputSettings, updateSpeechOutputSettings, voiceSettingKey,
} from '../services/speech/speechOutputSettings'

export interface SpokenUtterance {
  id: number
  text: string
  language: SpeechLanguage
}

const ELAPSED_TICK_MS = 200

// Sign -> speech playback (text-to-speech). Instantiated once in
// LiveConversationPage so the speak-aloud control, status line and the mic
// echo guard all read the same state. Sentences are queued, never dropped:
// a new one waits for the current one to finish.
export function useSpeechSynthesis() {
  const service = getSpeechSynthesisService()
  const [settings, setSettings] = useState(getSpeechOutputSettings)
  const [voices, setVoices] = useState(() => service.getVoices())
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [current, setCurrent] = useState<SpokenUtterance | null>(null)
  const [lastSpoken, setLastSpoken] = useState<SpokenUtterance | null>(null)
  const [progress, setProgress] = useState(0)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const queue = useRef<SpokenUtterance[]>([])
  const active = useRef<SpokenUtterance | null>(null)
  const nextId = useRef(0)
  const startedAt = useRef(0)
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null)
  const mounted = useRef(true)

  useEffect(() => subscribeSpeechOutputSettings(setSettings), [])
  useEffect(() => {
    const refresh = () => setVoices(service.getVoices())
    refresh()
    return service.onVoicesChanged(refresh)
  }, [service])

  const stopTicker = useCallback(() => {
    if (ticker.current) clearInterval(ticker.current)
    ticker.current = null
  }, [])

  const speakNext = useCallback(() => {
    if (active.current || !mounted.current) return
    const next = queue.current.shift()
    if (!next) {
      setIsSpeaking(false)
      setCurrent(null)
      stopTicker()
      return
    }
    const latest = getSpeechOutputSettings()
    const voice = pickVoice(service.getVoices(), next.language, latest[voiceSettingKey(next.language)])
    active.current = next
    // Marked speaking before the engine's own onstart so the mic echo guard
    // engages before the first sound, not after it.
    setIsSpeaking(true)
    setCurrent(next)
    setLastSpoken(next)
    setProgress(0)
    setElapsedMs(0)
    setError(null)
    startedAt.current = Date.now()
    stopTicker()
    ticker.current = setInterval(() => setElapsedMs(Date.now() - startedAt.current), ELAPSED_TICK_MS)
    const finish = () => {
      if (active.current !== next) return
      active.current = null
      setProgress(1)
      setElapsedMs(Date.now() - startedAt.current)
      speakNext()
    }
    // A Filipino voice gets lone digits back as Filipino words (plan D6); the text shown stays as written.
    service.speak(speakableNumbers(next.text, next.language), {
      lang: voice?.lang ?? SPEECH_LANG_TAGS[next.language],
      voiceUri: voice?.uri ?? null,
      rate: latest.rate,
      onStart: () => { startedAt.current = Date.now() },
      onBoundary: charIndex => {
        if (active.current === next) setProgress(Math.min(1, charIndex / Math.max(1, next.text.length)))
      },
      onEnd: finish,
      onError: message => {
        setError(message)
        finish()
      },
    })
  }, [service, stopTicker])

  const speak = useCallback((text: string, language?: SpeechLanguage) => {
    const trimmed = text.trim()
    if (!trimmed) return
    queue.current.push({ id: ++nextId.current, text: trimmed, language: language ?? getSpeechOutputSettings().language })
    speakNext()
  }, [speakNext])

  const cancel = useCallback(() => {
    queue.current = []
    active.current = null
    service.cancel()
    stopTicker()
    setIsSpeaking(false)
    setCurrent(null)
  }, [service, stopTicker])

  const replay = useCallback(() => {
    if (!lastSpoken) return
    cancel()
    speak(lastSpoken.text, lastSpoken.language)
  }, [cancel, lastSpoken, speak])

  // Stop talking when the Live page unmounts (End session, navigation).
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      queue.current = []
      active.current = null
      service.cancel()
      stopTicker()
    }
  }, [service, stopTicker])

  const setLanguage = useCallback((language: SpeechLanguage) => {
    setSettings(updateSpeechOutputSettings({ language }))
  }, [])
  const setRate = useCallback((rate: SpeechRate) => {
    setSettings(updateSpeechOutputSettings({ rate }))
  }, [])
  const setAutoSpeak = useCallback((autoSpeak: boolean) => {
    setSettings(updateSpeechOutputSettings({ autoSpeak }))
  }, [])

  return {
    supported: service.isSupported(),
    settings,
    voices,
    hasVoiceFor: (language: SpeechLanguage) => voicesForLanguage(voices, language).length > 0,
    isSpeaking,
    current,
    lastSpoken,
    progress,
    elapsedMs,
    error,
    speak,
    replay,
    cancel,
    setLanguage,
    setAutoSpeak,
    setRate,
  }
}

export type SpeechSynthesisState = ReturnType<typeof useSpeechSynthesis>
