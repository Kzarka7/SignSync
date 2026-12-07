import type { ConversationMessage } from '../types/message'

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
}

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
  const next = correction.correctedLabel === correction.predictedLabel ? others : [...others, correction]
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

export function replaceCorrections(corrections: SignCorrection[], storage: Storage | null = defaultStorage()) {
  writeCorrections(corrections, storage)
}
