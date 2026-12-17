// Minimal ambient types for the Web Speech API (SpeechRecognition), which
// isn't included in TypeScript's default DOM lib. Only the pieces
// RealSpeechRecognitionService actually uses are declared.
interface SpeechRecognitionResultLike {
  isFinal: boolean
  0: { transcript: string; confidence: number }
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean
  interimResults: boolean
  lang: string
  // On-device recognition (Chrome/Edge 139+): audio stays on this computer. Needs the language pack installed.
  processLocally?: boolean
  start(): void
  stop(): void
  abort(): void
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
}

// The static on-device helpers (SpeechRecognition.available / install); absent in older browsers.
type OnDeviceAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable'
interface SpeechRecognitionConstructorLike {
  new (): SpeechRecognitionLike
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<OnDeviceAvailability>
  install?: (options: { langs: string[]; processLocally: boolean }) => Promise<boolean>
}

interface Window {
  SpeechRecognition?: SpeechRecognitionConstructorLike
  webkitSpeechRecognition?: SpeechRecognitionConstructorLike
}
