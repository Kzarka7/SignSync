import type { QuickPhrase } from '../types/phrase'
import type { SavedSession } from '../types/session'

export interface RankedPhrase extends QuickPhrase {
  uses: number
}

// Orders quick phrases by how often they were really used in saved
// sessions (most used first). Unused phrases follow in their original
// order with uses = 0, so the dashboard never invents a frequency.
export function rankPhrasesByUse(phrases: QuickPhrase[], sessions: Pick<SavedSession, 'phrasesUsed'>[]): RankedPhrase[] {
  const counts = new Map<string, number>()
  for (const session of sessions) {
    for (const text of session.phrasesUsed ?? []) {
      const key = text.trim().toLowerCase()
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  return phrases
    .map((phrase, index) => ({ ...phrase, uses: counts.get(phrase.text.trim().toLowerCase()) ?? 0, index }))
    .sort((a, b) => b.uses - a.uses || a.index - b.index)
    .map(({ index: _index, ...phrase }) => phrase)
}
