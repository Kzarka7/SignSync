// Sign -> speech output preferences. Stored in the browser (like
// recognitionSettings.ts) rather than the backend settings row, because the
// available voices are a property of this browser, not of the user account.
export type SpeechLanguage = 'en' | 'fil'
export type SpeechRate = 0.5 | 0.75 | 1 | 1.25 | 1.5

export interface SpeechOutputSettings {
  language: SpeechLanguage
  autoSpeak: boolean
  rate: SpeechRate
  // voiceURI per language; null = pick automatically (see pickVoice).
  voiceEn: string | null
  voiceFil: string | null
  // Language the microphone listens in (speech -> sign). Separate from
  // `language`, which is the language signed messages are spoken in.
  inputLanguage: SpeechLanguage
  // Microphone replies are sent on their own once the words stop changing for this long (ms); 0 = off, Send by hand.
  // Owner 2026-12-17. The microphone keeps listening for the next reply.
  autoSendMs: AutoSendMs
  // Where the microphone's speech is turned into text (owner 2026-12-17, offline speech). 'auto': the browser's
  // online recognition while there is internet, this computer when there isn't. 'local': always this computer.
  speechEngine: SpeechEngine
}
// auto: the browser's speech recognition (online, or on-device / Whisper when offline). whisper: always Whisper
// on the SignSync server (owner 2026-12-17, Settings toggle).
export type SpeechEngine = 'auto' | 'whisper'
export type AutoSendMs = 0 | 1500 | 2500 | 4000
export const AUTO_SEND_DELAYS: readonly AutoSendMs[] = [0, 1500, 2500, 4000]

// BCP-47 tags the browser's speech recognition is started with.
export const SPEECH_INPUT_TAGS: Record<SpeechLanguage, string> = { en: 'en-US', fil: 'fil-PH' }

export const SPEECH_LANGUAGES: { value: SpeechLanguage; label: string; short: string }[] = [
  { value: 'en', label: 'English', short: 'EN' },
  { value: 'fil', label: 'Filipino', short: 'FIL' },
]
export const SPEECH_RATES: readonly SpeechRate[] = [0.5, 0.75, 1, 1.25, 1.5]

export const DEFAULT_SPEECH_OUTPUT_SETTINGS: SpeechOutputSettings = {
  language: 'en',
  autoSpeak: true,
  rate: 1,
  voiceEn: null,
  voiceFil: null,
  inputLanguage: 'en',
  autoSendMs: 2500,
  speechEngine: 'auto',
}

const storageKey = 'signsync.speechOutputSettings'
let unsavedSettings: SpeechOutputSettings | undefined
const listeners = new Set<(settings: SpeechOutputSettings) => void>()

function sanitize(saved: Partial<SpeechOutputSettings> | null | undefined): SpeechOutputSettings {
  const d = DEFAULT_SPEECH_OUTPUT_SETTINGS
  return {
    language: saved?.language === 'en' || saved?.language === 'fil' ? saved.language : d.language,
    autoSpeak: typeof saved?.autoSpeak === 'boolean' ? saved.autoSpeak : d.autoSpeak,
    rate: SPEECH_RATES.includes(saved?.rate as SpeechRate) ? saved!.rate as SpeechRate : d.rate,
    voiceEn: typeof saved?.voiceEn === 'string' ? saved.voiceEn : null,
    voiceFil: typeof saved?.voiceFil === 'string' ? saved.voiceFil : null,
    inputLanguage: saved?.inputLanguage === 'en' || saved?.inputLanguage === 'fil' ? saved.inputLanguage : d.inputLanguage,
    autoSendMs: AUTO_SEND_DELAYS.includes(saved?.autoSendMs as AutoSendMs) ? saved!.autoSendMs as AutoSendMs : d.autoSendMs,
    // 'local' (on this computer) was the earlier name for the offline choice.
    speechEngine: saved?.speechEngine === 'whisper' || (saved?.speechEngine as string) === 'local' ? 'whisper' : d.speechEngine,
  }
}

export function getSpeechOutputSettings(): SpeechOutputSettings {
  if (unsavedSettings) return unsavedSettings
  try {
    const raw = localStorage.getItem(storageKey)
    return sanitize(raw ? JSON.parse(raw) : null)
  } catch {
    return { ...DEFAULT_SPEECH_OUTPUT_SETTINGS }
  }
}

export function updateSpeechOutputSettings(partial: Partial<SpeechOutputSettings>): SpeechOutputSettings {
  const next = sanitize({ ...getSpeechOutputSettings(), ...partial })
  try {
    localStorage.setItem(storageKey, JSON.stringify(next))
    unsavedSettings = undefined
  } catch {
    unsavedSettings = next
  }
  for (const listener of listeners) listener(next)
  return next
}

// Lets the Live page's language toggle and the Settings page stay in step.
export function subscribeSpeechOutputSettings(listener: (settings: SpeechOutputSettings) => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function voiceSettingKey(language: SpeechLanguage): 'voiceEn' | 'voiceFil' {
  return language === 'fil' ? 'voiceFil' : 'voiceEn'
}
