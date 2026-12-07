import type { ConversationMessage } from '../types/message'
import { elapsedSecondsBetween, formatElapsedTime } from '../utils/time'

// Rows and totals for the printable transcript (Session Summary → Print).
export interface PrintRow {
  time: string
  from: 'Signed' | 'Spoken' | 'Phrase'
  text: string
  confidence: string
  note: string
}

export function printRows(messages: readonly ConversationMessage[], startedAtMs: number, showConfidence: boolean): PrintRow[] {
  return messages.map(message => ({
    time: formatElapsedTime(elapsedSecondsBetween(startedAtMs, new Date(message.timestamp).getTime())),
    from: message.source === 'sign' ? 'Signed' : message.source === 'speech' ? 'Spoken' : 'Phrase',
    text: message.text,
    confidence: showConfidence && typeof message.confidence === 'number' ? `${Math.round(message.confidence)}%` : '',
    note: message.correctedFrom ? `Corrected (recognized as ${message.correctedFrom})` : '',
  }))
}

export function printTotals(messages: readonly ConversationMessage[]) {
  const signed = messages.filter(m => m.source === 'sign')
  const scores = signed.map(m => m.confidence).filter((c): c is number => typeof c === 'number')
  return {
    messages: messages.length,
    signed: signed.length,
    spoken: messages.filter(m => m.source === 'speech').length,
    phrases: messages.filter(m => m.source === 'phrase').length,
    corrections: signed.filter(m => m.correctedFrom).length,
    // Signed messages only: their scores come from the recognition model.
    signedConfidence: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
  }
}
