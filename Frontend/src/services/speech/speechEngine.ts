import type { TranscriptUpdate } from '../../types/speech'
import type { SpeechEngineUsed } from '../../types/message'
import { API_BASE_URL } from '../api/client'
import { joinWords } from './joinWords'
import { whisperHint } from './whisperHint'
import { createSpeechRecognitionService, type ISpeechRecognitionService } from './speechRecognitionService'
import { getSpeechOutputSettings, SPEECH_INPUT_TAGS, type SpeechEngine, type SpeechLanguage } from './speechOutputSettings'

// Offline speech-to-text (owner 2026-12-17, "2026-12-17 Live reply, mirror, full screen, distance").
// Which engine turns the Live microphone into text:
//   1. online   - the browser's speech recognition (Chrome/Edge send the audio to their service). Default with internet.
//   2. on-device - the same API with processLocally (Chrome/Edge 139+), once the language pack is installed.
//   3. server   - SignSync's own backend on this PC runs Whisper (Backend/app/speech.py).
// "auto" uses 1 while online and falls back to 2, then 3, when offline or when the online service fails (network).
// "local" never uses 1: the audio stays on this computer.

export type OnDeviceStatus = OnDeviceAvailability | 'unsupported'
export type EngineKind = 'online' | 'on-device' | 'server'
export interface ServerSpeechStatus { available: boolean; model?: string; reason?: string }

function speechConstructor() {
  return typeof window === 'undefined' ? undefined : window.SpeechRecognition ?? window.webkitSpeechRecognition
}

// Whether the browser can recognize this language on the computer itself.
export async function onDeviceStatus(language: SpeechLanguage): Promise<OnDeviceStatus> {
  const ctor = speechConstructor()
  if (!ctor?.available) return 'unsupported'
  try {
    return await ctor.available({ langs: [SPEECH_INPUT_TAGS[language]], processLocally: true })
  } catch {
    return 'unsupported'
  }
}

// Downloads the browser's language pack. Must be called from a click (the browser may ask the user first).
export async function installOnDevice(language: SpeechLanguage): Promise<boolean> {
  const ctor = speechConstructor()
  if (!ctor?.install) return false
  try {
    return await ctor.install({ langs: [SPEECH_INPUT_TAGS[language]], processLocally: true })
  } catch {
    return false
  }
}

export async function serverSpeechStatus(): Promise<ServerSpeechStatus> {
  try {
    const response = await fetch(`${API_BASE_URL}/speech/status`)
    if (!response.ok) return { available: false, reason: `The SignSync server answered ${response.status}.` }
    return await response.json() as ServerSpeechStatus
  } catch {
    return { available: false, reason: 'The SignSync server is not running.' }
  }
}

// How often the recording so far is sent for a fresh transcript while the person speaks.
export const SERVER_SEND_EVERY_MS = 1500

// Records the microphone and sends the whole recording so far to the backend every SERVER_SEND_EVERY_MS; each
// answer replaces the transcript (Whisper re-reads the full reply, so earlier words can improve). One request at
// a time. While paused (SignSync speaking) the recorder is paused, so that audio is never sent.
export class ServerSpeechRecognitionService implements ISpeechRecognitionService {
  private stream: MediaStream | null = null
  private recorder: MediaRecorder | null = null
  private chunks: Blob[] = []
  private sentChunks = 0
  private busy = false
  private stopped = false
  private timer: ReturnType<typeof setInterval> | null = null
  // Echo guard (plan E7): a pause that comes before the microphone opens is applied as soon as recording starts,
  // so SignSync's own voice never reaches the live words or the final pass.
  private paused = false
  // The Whisper model behind the current text: the live model's name, then the final pass's (plan F3).
  model: string | null = null

  constructor(private readonly language: SpeechLanguage, private readonly baseUrl = API_BASE_URL) {}

  start(onUpdate: (update: TranscriptUpdate) => void, onError?: (message: string) => void) {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError?.('This browser cannot record the microphone.')
      return
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      if (this.stopped) { stream.getTracks().forEach(track => track.stop()); return }
      this.stream = stream
      // Blocked in the address bar or unplugged while on: the recording just ends, with no error of its own.
      // stop() from here does not fire "ended". The next try says which of the two it was (plan F2).
      stream.getTracks().forEach(track => track.addEventListener?.('ended', () => {
        if (!this.stopped) onError?.('The microphone was disconnected.')
      }))
      const recorder = new MediaRecorder(stream)
      this.recorder = recorder
      recorder.ondataavailable = event => { if (event.data.size) this.chunks.push(event.data) }
      recorder.start(500)
      if (this.paused) recorder.pause()
      this.timer = setInterval(() => { void this.send(onUpdate, onError) }, SERVER_SEND_EVERY_MS)
    }).catch(error => {
      if (this.stopped) return
      onError?.((error as DOMException | undefined)?.name === 'NotFoundError' ? 'Speech recognition error: audio-capture' : 'The browser blocked the microphone.')
    })
  }

  private async send(onUpdate: (update: TranscriptUpdate) => void, onError?: (message: string) => void) {
    if (this.busy || this.stopped || this.chunks.length === this.sentChunks) return
    this.busy = true
    this.sentChunks = this.chunks.length
    try {
      const body = await this.post(false)
      if (!this.stopped && body.text) {
        this.model = body.model ?? this.model
        onUpdate({ text: body.text, isFinal: false, confidence: body.confidence ?? null })
      }
    } catch (error) {
      if (!this.stopped) {
        onError?.(`Offline speech failed: ${error instanceof Error ? error.message : String(error)}`)
        this.stop()
      }
    } finally {
      this.busy = false
    }
  }

  private mimeType = 'audio/webm'

  private async post(final: boolean): Promise<{ text?: string; confidence?: number | null; model?: string | null }> {
    const response = await fetch(`${this.baseUrl}/speech/transcribe?language=${this.language}${final ? '&final=true' : ''}&hint=${encodeURIComponent(whisperHint(this.language))}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: new Blob(this.chunks, { type: this.recorder?.mimeType || this.mimeType }),
    })
    if (!response.ok) {
      const detail = await response.json().then(body => body?.detail, () => null)
      throw new Error(typeof detail === 'string' ? detail : `The SignSync server answered ${response.status}.`)
    }
    return await response.json() as { text?: string; confidence?: number | null; model?: string | null }
  }

  // Stops recording, waits for the last piece of audio, and transcribes the whole recording once more with the
  // accurate (final) pass. Without this, words said after the last 1.5 s update were never sent.
  async finish(): Promise<TranscriptUpdate | null> {
    if (this.stopped) return null
    this.stopped = true
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    const recorder = this.recorder
    if (recorder) this.mimeType = recorder.mimeType || this.mimeType
    if (recorder && recorder.state !== 'inactive') {
      // The last dataavailable fires before 'stop'.
      await new Promise<void>(resolve => { recorder.addEventListener('stop', () => resolve(), { once: true }); recorder.stop() })
    }
    this.stream?.getTracks().forEach(track => track.stop())
    this.recorder = null
    this.stream = null
    while (this.busy) await new Promise(resolve => setTimeout(resolve, 50))
    if (!this.chunks.length) return null
    try {
      const body = await this.post(true)
      if (!body.text) return null
      this.model = body.model ?? this.model
      return { text: body.text, isFinal: true, confidence: body.confidence ?? null }
    } catch {
      return null
    }
  }

  stop() {
    this.stopped = true
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop()
    this.stream?.getTracks().forEach(track => track.stop())
    this.recorder = null
    this.stream = null
  }

  pause() { this.paused = true; if (this.recorder?.state === 'recording') this.recorder.pause() }
  resume() { this.paused = false; if (this.recorder?.state === 'paused') this.recorder.resume() }
}

export interface EngineChoice { kind: EngineKind | null; reason?: string }

// The engine for this start. Pure apart from the two status checks, so it can be tested.
export async function chooseEngine(language: SpeechLanguage, options: {
  engine?: SpeechEngine; online?: boolean
  onDevice?: (language: SpeechLanguage) => Promise<OnDeviceStatus>
  server?: () => Promise<ServerSpeechStatus>
} = {}): Promise<EngineChoice> {
  const engine = options.engine ?? getSpeechOutputSettings().speechEngine
  const online = options.online ?? (typeof navigator === 'undefined' || navigator.onLine !== false)
  if (engine === 'whisper') {
    const server = await (options.server ?? serverSpeechStatus)()
    return server.available ? { kind: 'server' } : { kind: null, reason: server.reason }
  }
  if (online) return { kind: 'online' }
  if ((await (options.onDevice ?? onDeviceStatus)(language)) === 'available') return { kind: 'on-device' }
  const server = await (options.server ?? serverSpeechStatus)()
  if (server.available) return { kind: 'server' }
  return { kind: null, reason: server.reason }
}

function engineService(kind: EngineKind, language: SpeechLanguage): ISpeechRecognitionService {
  if (kind === 'server') return new ServerSpeechRecognitionService(language)
  return createSpeechRecognitionService(SPEECH_INPUT_TAGS[language], { processLocally: kind === 'on-device' })
}

// The microphone service Live uses (useSpeechRecognition). Picks the engine on start; in "auto", an online
// failure for lack of network moves this start to the offline engines once; the words heard online stay in front.
export class AutoSpeechRecognitionService implements ISpeechRecognitionService {
  private inner: ISpeechRecognitionService | null = null
  private stopped = false
  private paused = false
  private heard = ''
  private heardOnline = ''
  kind: EngineKind | null = null

  constructor(private readonly language: SpeechLanguage, private readonly choose = chooseEngine) {}

  start(onUpdate: (update: TranscriptUpdate) => void, onError?: (message: string) => void) {
    const begin = (choice: EngineChoice, fellBack: boolean) => {
      if (this.stopped) return
      if (!choice.kind) {
        onError?.(`Offline speech is not set up. ${choice.reason ?? ''} See Live settings › Speech recognition.`.trim())
        return
      }
      this.kind = choice.kind
      const inner = engineService(choice.kind, this.language)
      this.inner = inner
      inner.start(update => {
        const text = joinWords(this.heardOnline, update.text)
        this.heard = text
        onUpdate({ ...update, text })
      }, message => {
        if (!fellBack && choice.kind === 'online' && /network/i.test(message)) {
          inner.stop()
          this.heardOnline = this.heard
          void this.choose(this.language, { online: false }).then(next => begin(next, true))
          return
        }
        onError?.(message)
      })
      if (this.paused) inner.pause()
    }
    void this.choose(this.language).then(choice => begin(choice, false))
  }

  stop() { this.stopped = true; this.inner?.stop() }
  async finish(): Promise<TranscriptUpdate | null> {
    this.stopped = true
    const inner = this.inner
    if (inner?.finish) {
      const final = await inner.finish()
      return final?.text ? { ...final, text: joinWords(this.heardOnline, final.text) } : final
    }
    inner?.stop()
    return null
  }
  pause() { this.paused = true; this.inner?.pause() }
  resume() { this.paused = false; this.inner?.resume() }

  // Plan F3: saved on the message. Null until an engine was chosen (or none could be).
  engineUsed(): SpeechEngineUsed | null {
    if (this.kind === 'online') return { kind: 'browser-online' }
    if (this.kind === 'on-device') return { kind: 'browser-on-device' }
    if (this.kind !== 'server') return null
    const model = this.inner instanceof ServerSpeechRecognitionService ? this.inner.model : null
    return model ? { kind: 'whisper', model } : { kind: 'whisper' }
  }
}
