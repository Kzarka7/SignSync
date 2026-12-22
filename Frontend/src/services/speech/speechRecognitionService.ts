import { TranscriptUpdate } from '../../types/speech'
import type { SpeechEngineUsed } from '../../types/message'
import { averageSpeechConfidence } from './speechConfidence'

// Decoupled from VITE_USE_MOCKS on purpose: speech recognition is a
// browser capability, not a backend call, so it has its own flag. Defaults
// to "false" (use the real Web Speech API) now that a real implementation
// exists - flip VITE_USE_MOCK_SPEECH=true to fall back to the scripted
// demo words, e.g. when testing on a browser without mic access.
const USE_MOCK_SPEECH = (import.meta.env.VITE_USE_MOCK_SPEECH ?? 'false') === 'true'

// The contract AvatarPanel/useSpeechRecognition depends on.
export interface ISpeechRecognitionService {
  start(onUpdate: (update: TranscriptUpdate) => void, onError?: (message: string) => void): void
  stop(): void
  // Echo guard: while the app itself is speaking (sign -> speech), ignore
  // what the mic hears so the app's own voice is not transcribed. Words
  // already recognized are kept.
  pause(): void
  resume(): void
  // Optional: stop and return the best text for everything heard, including the words after the last update
  // (Whisper transcribes the whole recording once more). Services without it are simply stopped.
  finish?(): Promise<TranscriptUpdate | null>
  // Optional: the engine (and Whisper model) that produced the text, saved on the message (plan F3).
  engineUsed?(): SpeechEngineUsed | null
}

const MOCK_WORDS = ['Please', 'follow', 'me', 'to', 'the', 'triage', 'room.']

class MockSpeechRecognitionService implements ISpeechRecognitionService {
  private timer: ReturnType<typeof setInterval> | null = null
  private index = 0
  private accumulated = ''
  private paused = false

  start(onUpdate: (update: TranscriptUpdate) => void) {
    this.index = 0
    this.accumulated = ''
    this.paused = false
    this.timer = setInterval(() => {
      if (this.paused) return
      if (this.index >= MOCK_WORDS.length) {
        this.stop()
        return
      }
      this.accumulated = `${this.accumulated} ${MOCK_WORDS[this.index]}`.trim()
      onUpdate({ text: this.accumulated, isFinal: false })
      this.index += 1
    }, 450)
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  pause() { this.paused = true }
  resume() { this.paused = false }
}

// Real implementation: wraps the browser's native Web Speech API
// (SpeechRecognition / webkitSpeechRecognition). Supported in Chrome and
// Edge; not supported in Firefox or Safari as of this writing - callers
// get a clear onError message in that case instead of a silent failure.
class RealSpeechRecognitionService implements ISpeechRecognitionService {
  private recognition: SpeechRecognitionLike | null = null
  private finalTranscript = ''
  private finalConfidences: number[] = []
  private manuallyStopped = false
  private paused = false
  // Echo guard (plan E7): results that already existed while paused are SignSync's own voice, even when the
  // engine finalizes them after resume (it can lag the audio by about a second).
  private echoBelow = 0
  // Words shown but not finalized yet, and how many results the engine has given so far.
  private interim = ''
  private resultCount = 0

  constructor(private readonly lang: string, private readonly processLocally = false) {}

  start(onUpdate: (update: TranscriptUpdate) => void, onError?: (message: string) => void) {
    const SpeechRecognitionCtor = window.SpeechRecognition ?? window.webkitSpeechRecognition

    if (!SpeechRecognitionCtor) {
      onError?.('Speech recognition is not supported in this browser. Try Chrome or Edge.')
      return
    }

    this.finalTranscript = ''
    this.finalConfidences = []
    this.manuallyStopped = false
    this.paused = false
    this.echoBelow = 0
    this.interim = ''
    this.resultCount = 0

    const recognition = new SpeechRecognitionCtor()
    recognition.continuous = true
    recognition.interimResults = true
    // 'en-US' or 'fil-PH' from the microphone language setting. Chrome and
    // Edge both recognize Filipino; textToGlosses handles either language.
    recognition.lang = this.lang
    // Offline (owner 2026-12-17): the browser's on-device model, chosen by speechEngine.ts when its pack is installed.
    if (this.processLocally) recognition.processLocally = true

    recognition.onresult = (event) => {
      // The engine can fire one more "final" result asynchronously after
      // .stop() has already been called (it flushes whatever was still
      // interim). Without this guard that stray event lands after the
      // caller has already read the transcript and cleared it for
      // submission, silently refilling the box with the same words and
      // forcing a second submit for the same speech.
      if (this.manuallyStopped) return
      this.resultCount = event.results.length
      // Heard while paused = the app's own voice; drop it. Earlier words
      // stay in finalTranscript, so the transcript continues on resume.
      if (this.paused) { this.echoBelow = event.results.length; return }

      let interimTranscript = ''

      for (let i = Math.max(event.resultIndex, this.echoBelow); i < event.results.length; i++) {
        const result = event.results[i]
        if (result.isFinal) {
          this.finalTranscript += `${result[0].transcript} `
          this.finalConfidences.push(result[0].confidence)
        } else {
          interimTranscript += result[0].transcript
        }
      }

      this.interim = interimTranscript
      // Chrome starts each later phrase with a space of its own.
      const combined = `${this.finalTranscript}${interimTranscript}`.replace(/\s+/g, ' ').trim()
      onUpdate({ text: combined, isFinal: interimTranscript === '' && this.finalTranscript !== '',
        confidence: averageSpeechConfidence(this.finalConfidences) })
    }

    recognition.onerror = (event) => {
      // "no-speech" fires often and isn't worth surfacing as an error -
      // it just means the engine paused during silence, onend below
      // handles restarting it.
      if (event.error !== 'no-speech') {
        onError?.(`Speech recognition error: ${event.error}`)
      }
    }

    recognition.onend = () => {
      // Some browsers stop the engine after a pause even with
      // continuous = true. Restart automatically unless the user
      // actually pressed stop.
      if (!this.manuallyStopped) {
        this.keepInterim()
        // A restarted engine numbers its results from zero again.
        this.echoBelow = 0
        this.resultCount = 0
        recognition.start()
      }
    }

    this.recognition = recognition
    recognition.start()
  }

  // Words the engine has not finalized are kept as they are shown: their final version will not be read.
  private keepInterim() {
    if (this.interim.trim()) this.finalTranscript += `${this.interim} `
    this.interim = ''
  }

  stop() {
    this.manuallyStopped = true
    this.recognition?.stop()
    this.recognition = null
  }

  // SignSync starts speaking. What the person said so far stays, also a phrase the engine has not finalized: from
  // here on that phrase can take in SignSync's voice, so everything it still says about it is skipped.
  pause() {
    if (!this.paused) {
      this.keepInterim()
      this.echoBelow = this.resultCount
    }
    this.paused = true
  }
  resume() { this.paused = false }
}

// `lang` is a BCP-47 tag: 'en-US' (default) or 'fil-PH' (see SPEECH_INPUT_TAGS).
export function createSpeechRecognitionService(lang = 'en-US', { processLocally = false } = {}): ISpeechRecognitionService {
  return USE_MOCK_SPEECH ? new MockSpeechRecognitionService() : new RealSpeechRecognitionService(lang, processLocally)
}