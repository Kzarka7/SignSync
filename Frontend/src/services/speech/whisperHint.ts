// Plan E2: the words SignSync can sign, in the microphone's language, sent with each Whisper request so the
// backend can prompt Whisper toward them (Backend/app/speech.py vocabulary_prompt). Comma separated.
import { ENGLISH_WORDS, FILIPINO } from '../nlp/signWords'
import type { SpeechLanguage } from './speechOutputSettings'

const cache = new Map<SpeechLanguage, string>()

export function signWordList(language: SpeechLanguage): string[] {
  const labels = Object.keys(FILIPINO)
  const words = language === 'fil'
    ? labels.map(label => FILIPINO[label])
    : labels.map(label => ENGLISH_WORDS[label] ?? label.toLowerCase().replace(/_/g, ' '))
  return [...new Set(words.map(word => word.replace(/,/g, ' ').trim()).filter(Boolean))]
}

export function whisperHint(language: SpeechLanguage): string {
  let hint = cache.get(language)
  if (hint === undefined) cache.set(language, hint = signWordList(language).join(', '))
  return hint
}
