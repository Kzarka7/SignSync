// Pure voice helpers for text-to-speech (no browser globals), kept apart
// from speechSynthesisService.ts so they can be unit-tested in Node.
import type { SpeechLanguage } from './speechOutputSettings'

export interface SpeechVoice {
  uri: string
  name: string
  lang: string
  local: boolean
}

export const SPEECH_LANG_TAGS: Record<SpeechLanguage, string> = { en: 'en-US', fil: 'fil-PH' }

// BCP-47 prefixes tried in order for each output language. Filipino voices
// are reported as fil-PH by Edge (Angelo/Blessica) and occasionally tl-PH.
const VOICE_PREFERENCES: Record<SpeechLanguage, string[]> = {
  en: ['en-us', 'en-ph', 'en-gb', 'en'],
  fil: ['fil-ph', 'fil', 'tl-ph', 'tl'],
}

function normalizeLang(lang: string) {
  return lang.replace(/_/g, '-').toLowerCase()
}

export function voicesForLanguage(voices: readonly SpeechVoice[], language: SpeechLanguage) {
  const prefixes = VOICE_PREFERENCES[language]
  const rank = (voice: SpeechVoice) => {
    const lang = normalizeLang(voice.lang)
    const index = prefixes.findIndex(prefix => lang === prefix || lang.startsWith(prefix + '-'))
    return index === -1 ? Infinity : index
  }
  return voices
    .filter(voice => rank(voice) !== Infinity)
    .sort((a, b) => rank(a) - rank(b)
      // Edge's "Online (Natural)" voices sound far better than the legacy local ones.
      || Number(/natural/i.test(b.name)) - Number(/natural/i.test(a.name)))
}

// The voice to speak `language` with: the saved choice when this browser
// still has it, otherwise the best automatic match, otherwise null (the
// browser then uses its default voice for the utterance's lang tag).
export function pickVoice(voices: readonly SpeechVoice[], language: SpeechLanguage, preferredUri: string | null) {
  const matches = voicesForLanguage(voices, language)
  return matches.find(voice => voice.uri === preferredUri) ?? matches[0] ?? null
}

// Chrome silently stops utterances longer than ~15 s, so long text is
// queued as several shorter utterances split on word boundaries.
export function splitForSpeech(text: string, maxLength = 160): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const chunks: string[] = []
  let current = ''
  for (const word of words) {
    if (current && current.length + 1 + word.length > maxLength) {
      chunks.push(current)
      current = word
    } else {
      current = current ? `${current} ${word}` : word
    }
  }
  if (current) chunks.push(current)
  return chunks
}
