import type { ComposableEntry } from './composedSigns'

// Hands a recognition session's growing transcript to a listener one entry
// at a time. A composed sign (FATHER + MOTHER -> PARENTS) does not add an
// entry: it replaces the last one in place (appendComposed). Counting entries
// alone would miss that, so the cursor also remembers the last entry it
// delivered and reports a replacement with the id of the entry it replaces.

export interface TranscriptCursor<T extends ComposableEntry = ComposableEntry> {
  count: number
  last: T | null
}

export interface TranscriptEvent<T extends ComposableEntry = ComposableEntry> {
  entry: T
  // requestId of the delivered entry this one replaces (a composed sign).
  replaces?: string
}

// Puts `item` where the item with id `replaces` was, or at the end.
export function replaceOrAppend<T extends { id: string }>(items: readonly T[], item: T, replaces?: string): T[] {
  const index = replaces === undefined ? -1 : items.findIndex(existing => existing.id === replaces)
  if (index < 0) return [...items, item]
  return [...items.slice(0, index), item, ...items.slice(index + 1)]
}

export const startCursor = <T extends ComposableEntry>(): TranscriptCursor<T> => ({ count: 0, last: null })

export function nextTranscriptEvents<T extends ComposableEntry>(transcript: readonly T[], cursor: TranscriptCursor<T>) {
  const events: TranscriptEvent<T>[] = []
  if (cursor.count > 0 && cursor.count <= transcript.length && transcript[cursor.count - 1] !== cursor.last) {
    events.push({ entry: transcript[cursor.count - 1], replaces: cursor.last?.requestId })
  }
  for (let index = cursor.count; index < transcript.length; index++) events.push({ entry: transcript[index] })
  const next: TranscriptCursor<T> = { count: transcript.length, last: transcript[transcript.length - 1] ?? null }
  return { events, cursor: next }
}
