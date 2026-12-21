import type { EngineChoice } from './speech/speechEngine'

// Plan F1: what Session setup checks before Begin, beyond the camera, microphone and server (those block
// Begin, beginBlock.ts). These only warn: Begin still works, and each says what to do.
// `advice` is the text to translate (with `vars` filled in); `detail` is the server's own reason, as sent.
export type PreflightState = 'checking' | 'ready' | 'warning'
export interface PreflightCheck { state: PreflightState; advice?: string; vars?: Record<string, string>; detail?: string }

export const CHECKING: PreflightCheck = { state: 'checking' }
export const READY: PreflightCheck = { state: 'ready' }

// The sign model: Live's own model, loaded by the server and answering "ready".
export function modelCheck(server: 'checking' | 'online' | 'offline', result: 'ready' | 'failed' | null): PreflightCheck {
  if (server === 'offline') return { state: 'warning', advice: 'The sign model needs the SignSync server. Start the backend first.' }
  if (result === 'ready') return READY
  if (result === 'failed') return { state: 'warning', advice: 'The sign model did not load. Check the backend window for errors and the SignSync Dataset folder, then press Check again.' }
  return CHECKING
}

// Speech to text, for the microphone language and the engine chosen in Live settings.
export function speechCheck(choice: EngineChoice | null, browserHasSpeech: boolean): PreflightCheck {
  if (!choice) return CHECKING
  if (!choice.kind) return { state: 'warning', advice: 'Speech to text is not available. See Live settings › Speech recognition.', detail: choice.reason }
  if (choice.kind !== 'server' && !browserHasSpeech) {
    return { state: 'warning', advice: 'This browser has no speech recognition. Use Chrome or Edge, or turn on Whisper in Live settings.' }
  }
  return READY
}

// The read-aloud voice for the conversation language. The browser lists its voices a moment after the page
// opens; until then (no voices at all) it is still checking.
export function voiceCheck(supported: boolean, voicesLoaded: boolean, hasVoice: boolean, languageName: string): PreflightCheck {
  if (!supported) return { state: 'warning', advice: 'This browser cannot read messages aloud. Use Chrome or Edge.' }
  if (!voicesLoaded) return CHECKING
  if (!hasVoice) {
    return { state: 'warning', advice: 'No {language} voice is installed. Add one in Windows Settings › Time & language › Speech, or choose the other language.', vars: { language: languageName } }
  }
  return READY
}

// Whether any check warns (Begin then says so, but still works).
export const anyWarning = (checks: readonly PreflightCheck[]) => checks.some(check => check.state === 'warning')
