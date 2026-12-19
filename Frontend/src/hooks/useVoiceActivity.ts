import { useEffect, useMemo, useRef } from 'react'
import { createVoiceDetector, levelDb } from '../services/speech/voiceActivity'

// Plan E3: the microphone level while the reply mic is on, for auto-send. Opens its own audio stream (the speech
// engines keep theirs) with the browser's echo cancellation, reads it every READ_MS and keeps when voice was last
// heard. If the browser refuses a stream or has no Web Audio, lastVoiceAt stays null and auto-send uses the words
// alone, as before.
const READ_MS = 50

export function useVoiceActivity(active: boolean) {
  const lastVoiceAt = useRef<number | null>(null)
  useEffect(() => {
    lastVoiceAt.current = null
    if (!active) return
    const AudioContextClass = typeof window !== 'undefined'
      ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined
    if (!navigator.mediaDevices?.getUserMedia || !AudioContextClass) return
    let cancelled = false
    let stream: MediaStream | null = null
    let context: AudioContext | null = null
    let timer: ReturnType<typeof setInterval> | null = null
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(opened => {
      if (cancelled) { opened.getTracks().forEach(track => track.stop()); return }
      stream = opened
      context = new AudioContextClass()
      const analyser = context.createAnalyser()
      analyser.fftSize = 1024
      context.createMediaStreamSource(opened).connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      const detector = createVoiceDetector()
      timer = setInterval(() => {
        analyser.getFloatTimeDomainData(samples)
        detector.update(levelDb(samples), performance.now())
        lastVoiceAt.current = detector.lastVoiceAt()
      }, READ_MS)
    }).catch(() => { /* no level: the words decide */ })
    return () => {
      cancelled = true
      if (timer) clearInterval(timer)
      stream?.getTracks().forEach(track => track.stop())
      void context?.close().catch(() => {})
      lastVoiceAt.current = null
    }
  }, [active])
  // Read at the moment auto-send checks (performance.now() time base). Stable across renders.
  return useMemo(() => ({ lastVoiceAt: () => lastVoiceAt.current }), [])
}
