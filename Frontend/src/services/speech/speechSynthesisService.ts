import { splitForSpeech, type SpeechVoice } from './speechVoices'

export type { SpeechVoice }

// Same flag as speechRecognitionService.ts: VITE_USE_MOCK_SPEECH=true swaps
// both speech directions for scripted stand-ins (e.g. a browser without audio).
const USE_MOCK_SPEECH = (import.meta.env.VITE_USE_MOCK_SPEECH ?? 'false') === 'true'

export interface SpeakOptions {
  lang: string
  voiceUri: string | null
  rate: number
  onStart?: () => void
  // Character offset into the full text, for progress display.
  onBoundary?: (charIndex: number) => void
  onEnd?: () => void
  onError?: (message: string) => void
}

// The contract useSpeechSynthesis depends on. A cloud voice (e.g. Azure
// fil-PH neural voices behind a backend /api/tts) can implement this later
// without changing the hook or the panels.
export interface ISpeechSynthesisService {
  isSupported(): boolean
  getVoices(): SpeechVoice[]
  onVoicesChanged(listener: () => void): () => void
  speak(text: string, options: SpeakOptions): void
  cancel(): void
}

class RealSpeechSynthesisService implements ISpeechSynthesisService {
  private generation = 0

  private get synth(): SpeechSynthesis | null {
    return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null
  }

  isSupported() {
    return this.synth !== null && typeof SpeechSynthesisUtterance !== 'undefined'
  }

  getVoices(): SpeechVoice[] {
    return (this.synth?.getVoices() ?? []).map(voice => ({
      uri: voice.voiceURI, name: voice.name, lang: voice.lang, local: voice.localService,
    }))
  }

  onVoicesChanged(listener: () => void) {
    const synth = this.synth
    if (!synth) return () => {}
    // Chrome/Edge load voices asynchronously; the list is empty until this fires.
    synth.addEventListener('voiceschanged', listener)
    return () => synth.removeEventListener('voiceschanged', listener)
  }

  speak(text: string, options: SpeakOptions) {
    const synth = this.synth
    if (!synth || !this.isSupported()) {
      options.onError?.('Text-to-speech is not supported in this browser. Try Edge or Chrome.')
      return
    }
    const chunks = splitForSpeech(text)
    if (!chunks.length) {
      options.onEnd?.()
      return
    }
    this.cancel()
    const generation = ++this.generation
    const voice = synth.getVoices().find(v => v.voiceURI === options.voiceUri) ?? null
    let offset = 0
    chunks.forEach((chunk, index) => {
      const utterance = new SpeechSynthesisUtterance(chunk)
      const chunkOffset = offset
      offset += chunk.length + 1
      utterance.lang = voice?.lang ?? options.lang
      if (voice) utterance.voice = voice
      utterance.rate = options.rate
      if (index === 0) utterance.onstart = () => { if (generation === this.generation) options.onStart?.() }
      utterance.onboundary = event => {
        if (generation === this.generation) options.onBoundary?.(chunkOffset + event.charIndex)
      }
      if (index === chunks.length - 1) {
        utterance.onend = () => { if (generation === this.generation) options.onEnd?.() }
      }
      utterance.onerror = event => {
        if (generation !== this.generation) return
        // cancel() fires "interrupted"/"canceled" on purpose - not a failure.
        if (event.error === 'interrupted' || event.error === 'canceled') return
        this.generation++
        options.onError?.(`Text-to-speech error: ${event.error}`)
      }
      synth.speak(utterance)
    })
  }

  cancel() {
    this.generation++
    this.synth?.cancel()
  }
}

// Scripted stand-in: "speaks" at roughly 150 words per minute without audio.
class MockSpeechSynthesisService implements ISpeechSynthesisService {
  private timers: ReturnType<typeof setTimeout>[] = []

  isSupported() { return true }

  getVoices(): SpeechVoice[] {
    return [
      { uri: 'mock-en', name: 'Mock English', lang: 'en-US', local: true },
      { uri: 'mock-fil', name: 'Mock Filipino', lang: 'fil-PH', local: true },
    ]
  }

  onVoicesChanged() { return () => {} }

  speak(text: string, options: SpeakOptions) {
    this.cancel()
    options.onStart?.()
    const words = text.split(/\s+/).filter(Boolean)
    let charIndex = 0
    words.forEach((word, index) => {
      const at = charIndex
      this.timers.push(setTimeout(() => options.onBoundary?.(at), (index * 400) / options.rate))
      charIndex += word.length + 1
    })
    this.timers.push(setTimeout(() => options.onEnd?.(), (words.length * 400) / options.rate))
  }

  cancel() {
    for (const timer of this.timers) clearTimeout(timer)
    this.timers = []
  }
}

let shared: ISpeechSynthesisService | null = null

// One instance per page: the browser has a single speech queue, so two
// services would cancel each other.
export function getSpeechSynthesisService(): ISpeechSynthesisService {
  shared ??= USE_MOCK_SPEECH ? new MockSpeechSynthesisService() : new RealSpeechSynthesisService()
  return shared
}
