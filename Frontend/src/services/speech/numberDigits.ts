import { SIGN_LEXICON } from '../nlp/signLexicon'
import { filipinoLink } from '../nlp/morphology'
import type { SpeechLanguage } from './speechOutputSettings'

// Plan D6 (owner, 2026-12-20): signed numbers print as digits, the way the browser's speech
// engine writes spoken numbers ("I have 2 friends.", "Numero 2.", "room 204").

type NumberEntry = { value: number; en: string; fil: string }
const NUMBERS: ReadonlyMap<string, NumberEntry> = new Map(Object.entries(SIGN_LEXICON)
  .filter(([, info]) => info.pos === 'number')
  .map(([label, info]) => [label, info as NumberEntry]))

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// The sentence with the word of each number sign in `labels` written as its digit. Only numbers that
// were signed are touched, so other words that look alike stay. In Filipino the linker goes with the
// word ("dalawang kaibigan" -> "2 kaibigan", "apat na upuan" -> "4 upuan"), as written Filipino does.
export function numbersAsDigits(text: string, labels: readonly string[], language: SpeechLanguage): string {
  let out = text
  for (const label of new Set(labels)) {
    const entry = NUMBERS.get(label)
    if (!entry) continue
    const word = language === 'fil' ? entry.fil : entry.en
    const forms = language === 'fil' ? [filipinoLink(word), word] : [word]
    out = out.replace(new RegExp(`(?<![\\p{L}\\d])(?:${forms.map(escape).join('|')})(?![\\p{L}\\d])`, 'giu'), String(entry.value))
  }
  return out
}

const FIL_DIGIT_WORDS: Readonly<Record<string, string>> = Object.fromEntries([...NUMBERS.values()].map(entry => [String(entry.value), entry.fil]))

// What the voice is given. English voices read "2" as "two"; a Filipino voice may read it in English,
// so a lone 1-10 becomes its Filipino word again, linked to a following word ("2 kaibigan" ->
// "dalawang kaibigan"). Longer numbers ("204") and times or amounts ("2:30", "1.5") are left as written.
export function speakableNumbers(text: string, language: SpeechLanguage): string {
  if (language !== 'fil') return text
  return text.replace(/(?<![\p{L}\d:.,₱$])(10|[1-9])(?![\d:]|[.,]\d)(\s+(?=\p{L}))?/gu,
    (_match, digit: string, space: string | undefined) => {
      const word = FIL_DIGIT_WORDS[digit]
      return space ? filipinoLink(word) + ' ' : word
    })
}
