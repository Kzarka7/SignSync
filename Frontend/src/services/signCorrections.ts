import type { ConversationMessage, SignedGloss } from '../types/message'
import { joinLetters } from './nlp/contextDecoder'
import { sentenceMeanings } from './nlp/signsToText'
import { signsToSentenceDetailed } from './speech/signSpeech'

// Sign corrections made in Live Conversation: the model's guess and the sign
// the user says was really signed. Kept in localStorage and exported as JSON
// from Settings, so wrong guesses can be reviewed against the dataset later.
// Labels only - no landmark clip is stored with a correction.
export const SIGN_CORRECTIONS_KEY = 'daloy:sign-corrections'
export const SIGN_CORRECTIONS_SCHEMA_VERSION = 1

export interface SignCorrection {
  messageId: string
  sessionId: string
  predictedLabel: string
  correctedLabel: string
  // 0-100 model confidence for the predicted label, when there was one.
  confidence: number | null
  model: string
  recognizedAt: string // ISO 8601, when the sign was recognized
  correctedAt: string // ISO 8601
  // One sign of a signed sentence (message.glosses): messageId is then that
  // sign's own id, and these say where it sat and how it had been read.
  utteranceId?: string
  glossIndex?: number
  // What the sentence decoder read the sign as (TWO when the model said V).
  reading?: string
  // 'model': the model's label was used; 'class' / 'context': the decoder
  // changed it. With predictedLabel this tells a model error (predicted is
  // wrong) from a decoder error (predicted right, reading wrong).
  decodedBy?: 'model' | 'class' | 'context' | 'dropped'
}

// A correction back to what was shown is no correction: it removes any earlier one.
export const correctionUnchanged = (correction: SignCorrection) =>
  correction.correctedLabel === (correction.reading ?? correction.predictedLabel)

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function getCorrections(storage: Storage | null = defaultStorage()): SignCorrection[] {
  try {
    const parsed = JSON.parse(storage?.getItem(SIGN_CORRECTIONS_KEY) ?? '[]')
    return Array.isArray(parsed) ? (parsed as SignCorrection[]) : []
  } catch {
    return []
  }
}

function writeCorrections(corrections: SignCorrection[], storage: Storage | null) {
  try {
    storage?.setItem(SIGN_CORRECTIONS_KEY, JSON.stringify(corrections))
  } catch {
    // Storage full or unavailable - the on-screen correction still applies.
  }
}

// One record per recognized sign: correcting the same message again replaces
// the earlier correction, and correcting it back to the model's guess
// removes it (the model was right after all).
export function saveCorrection(correction: SignCorrection, storage: Storage | null = defaultStorage()): SignCorrection[] {
  const others = getCorrections(storage).filter(c => c.messageId !== correction.messageId)
  const next = correctionUnchanged(correction) ? others : [...others, correction]
  writeCorrections(next, storage)
  return next
}

export function clearCorrections(storage: Storage | null = defaultStorage()) {
  writeCorrections([], storage)
}

export function correctionsExport(corrections: SignCorrection[], exportedAt = new Date().toISOString()) {
  return { schemaVersion: SIGN_CORRECTIONS_SCHEMA_VERSION, exportedAt, count: corrections.length, corrections }
}

// Model labels use underscores (THANK_YOU); captions show spaces.
export const labelToText = (label: string) => label.replace(/_/g, ' ')
export const textToLabel = (text: string) => text.trim().replace(/\s+/g, '_').toUpperCase()

// Replaces a sign message's text with the corrected label. The first
// correction remembers what the model said; later ones keep that original.
// Correcting back to the original guess clears the marker.
export function applyCorrection(messages: ConversationMessage[], messageId: string, correctedLabel: string): ConversationMessage[] {
  return messages.map(message => {
    if (message.id !== messageId || message.source !== 'sign') return message
    const original = message.correctedFrom ?? message.text
    const text = labelToText(correctedLabel)
    const { correctedFrom: _previous, ...rest } = message
    return text === original ? { ...rest, text } : { ...rest, text, correctedFrom: original }
  })
}

// Corrects one sign of a signed sentence and builds the sentence again from
// the signs as they now stand (the user's label is taken as it is, not re-read
// in context). The message remembers its first sentence; the sign remembers
// what it was read as. Correcting a sign back to that clears its marker, and
// the message's marker once no sign is corrected.
export function applyGlossCorrection(messages: ConversationMessage[], messageId: string, glossIndex: number,
  correctedLabel: string): ConversationMessage[] {
  return messages.map(message => {
    const gloss = message.glosses?.[glossIndex]
    if (message.id !== messageId || message.source !== 'sign' || !gloss) return message
    const original = gloss.correctedFrom ?? gloss.label
    const { correctedFrom: _previous, ...plain } = gloss
    // Correcting a left-out sign puts it back in the sentence (as the label chosen).
    const back = gloss.decodedBy === 'dropped' ? { decodedBy: 'model' as const } : {}
    const corrected: SignedGloss = correctedLabel === original ? { ...plain, ...back, label: original } : { ...plain, ...back, label: correctedLabel, correctedFrom: original }
    const glosses = message.glosses!.map((existing, index) => index === glossIndex ? corrected : existing)
    const used = glosses.filter(g => g.decodedBy !== 'dropped')
    const labels = joinLetters(used.map(g => g.label), used.map(() => 0))
    const text = signsToSentenceDetailed(labels, 'en').text || message.text
    // The subtitle wording follows the correction, in the language it was spoken in.
    const spoken = message.spoken && { language: message.spoken.language,
      text: message.spoken.language === 'en' ? text : signsToSentenceDetailed(labels, message.spoken.language).text || message.spoken.text }
    const { correctedFrom: firstText, spoken: _spoken, ...rest } = message
    const anyCorrected = glosses.some(g => g.correctedFrom)
    const keep = spoken ? { spoken } : {}
    const restored = !!back.decodedBy
    return anyCorrected || restored ? { ...rest, ...keep, glosses, text, correctedFrom: firstText ?? message.text } : { ...rest, ...keep, glosses, text: firstText ?? text }
  })
}

// The other meanings a signed sentence allows ("Where did you go?" for "Where are you going?"), in English and in the
// language it was spoken in; the one shown now is left out. Signs left out of the sentence stay out.
export function otherMeanings(message: ConversationMessage): { en: string; spoken?: string }[] {
  const used = (message.glosses ?? []).filter(g => g.decodedBy !== 'dropped')
  if (message.source !== 'sign' || used.length < 2) return []
  const labels = joinLetters(used.map(g => g.label), used.map(() => 0))
  const english = sentenceMeanings(labels, 'en')
  const spokenLanguage = message.spoken?.language
  const spoken = spokenLanguage && spokenLanguage !== 'en' ? sentenceMeanings(labels, spokenLanguage) : []
  return english.filter(reading => reading.text !== message.text)
    .map(reading => ({ en: reading.text, spoken: spokenLanguage === 'en' ? reading.text : spoken.find(s => s.tense === reading.tense)?.text }))
}

// The signer picked another meaning of their sentence: it replaces the text (and the spoken wording); the first
// wording is kept as correctedFrom, as for a corrected sign.
export function applyMeaning(messages: ConversationMessage[], messageId: string, meaning: { en: string; spoken?: string }): ConversationMessage[] {
  return messages.map(message => {
    if (message.id !== messageId || message.source !== 'sign') return message
    const spoken = message.spoken && meaning.spoken ? { spoken: { ...message.spoken, text: meaning.spoken } } : {}
    return { ...message, ...spoken, text: meaning.en, correctedFrom: message.correctedFrom ?? message.text }
  })
}

export function replaceCorrections(corrections: SignCorrection[], storage: Storage | null = defaultStorage()) {
  writeCorrections(corrections, storage)
}
