import { previewLabCaption } from '../landmarks/labCaptions'
import { ENGLISH_WORDS, FILIPINO, isSpelled, spelledWord } from '../nlp/signWords'
import { translateSigns } from '../nlp/signsToText'
import type { SpeechLanguage } from './speechOutputSettings'
import { numbersAsDigits } from './numberDigits'

// Sign -> spoken text. Recognized FSL signs arrive as model labels
// (THANK_YOU, IX-1, ...) in FSL order; this turns a run of them into
// sentences to speak, in English (default) or Filipino.
//
// Order of preference:
//   1. English only: the curated Lab caption rules (labCaptions.ts) when
//      they cover the whole run ("WAIT PLEASE" -> "Please wait.")
//   2. the NLP grammar (nlp/signsToText.ts): "IX-1 WANT WATER" ->
//      "I want water." / "Gusto ko ng tubig."
//   3. a word-for-word reading for anything the grammar does not cover
// Wording and rules are drafts for review by Deaf FSL signers and native speakers.

export { FILIPINO }

const QUESTION_LABELS = new Set(['WHAT', 'WHY', 'WHERE', 'WHEN', 'WHO', 'WHICH', 'HOW'])
// Labels that are not words to say (idle / rest outputs of older models).
const SILENT_LABELS = new Set(['REST', 'IDLE', 'IDLE_MOVEMENT'])

function plainWord(label: string) {
  return label.toLowerCase().replace(/_/g, ' ')
}

export function signWord(label: string, language: SpeechLanguage): string {
  if (isSpelled(label)) return spelledWord(label, language)
  if (language === 'fil') return FILIPINO[label] ?? ENGLISH_WORDS[label] ?? plainWord(label)
  return ENGLISH_WORDS[label] ?? plainWord(label)
}

function finishSentence(words: readonly string[], question: boolean) {
  const text = words.join(' ').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  const capitalized = text.charAt(0).toUpperCase() + text.slice(1)
  return /[.!?]$/.test(capitalized) ? capitalized : capitalized + (question ? '?' : '.')
}

// The plain reading: each sign's word in order.
export function wordForWord(labels: readonly string[], language: SpeechLanguage): string {
  const spoken = labels.filter(label => !SILENT_LABELS.has(label))
  return finishSentence(spoken.map(label => signWord(label, language)), spoken.some(label => QUESTION_LABELS.has(label)))
}

export type SentenceSource = 'curated' | 'grammar' | 'partial' | 'word-for-word'

// The sentence for a run of signs and which step produced it. Number signs print as digits (plan D6).
export function signsToSentenceDetailed(labels: readonly string[], language: SpeechLanguage): { text: string; source: SentenceSource } {
  const sentence = sentenceInWords(labels, language)
  return { ...sentence, text: numbersAsDigits(sentence.text, labels, language) }
}

function sentenceInWords(labels: readonly string[], language: SpeechLanguage): { text: string; source: SentenceSource } {
  const spoken = labels.filter(label => !SILENT_LABELS.has(label))
  if (!spoken.length) return { text: '', source: 'word-for-word' }
  if (language === 'en') {
    const curated = previewLabCaption(spoken)
    if (curated?.caption && curated.kind !== 'fallback') {
      // Single-sign captions ("Thank you") come without end punctuation;
      // end every sentence the same way as the grammar output does.
      const caption = curated.caption
      const question = spoken.some(label => QUESTION_LABELS.has(label))
      if (/[!?]$/.test(caption)) return { text: caption, source: 'curated' }
      return { text: caption.replace(/\.$/, '') + (question ? '?' : '.'), source: 'curated' }
    }
  }
  const translated = translateSigns(spoken, language, part => wordForWord(part, language))
  if (translated) return { text: translated.text, source: translated.kind }
  return { text: wordForWord(spoken, language), source: 'word-for-word' }
}

// One spoken sentence (or a few) for a run of signs, or '' when nothing is sayable.
export function signsToSentence(labels: readonly string[], language: SpeechLanguage): string {
  return signsToSentenceDetailed(labels, language).text
}

// A fingerspelled word (usually a name) is said as written in either
// language; all-caps letters are read as a word, not spelled out.
export function fingerspelledToSentence(word: string): string {
  const text = word.trim()
  if (!text) return ''
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase() + '.'
}
