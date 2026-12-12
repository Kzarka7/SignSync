import type { SavedSession } from '../types/session'
import { confidenceBand, type ConfidenceBand } from '../utils/confidence'

// Everything the statistics Dashboard shows, worked out from saved sessions
// only (nothing new is recorded). Pure: give it sessions and "now", get numbers.

export type StatsRange = '7d' | '30d' | 'all'
export const STATS_RANGE_DAYS: Record<Exclude<StatsRange, 'all'>, number> = { '7d': 7, '30d': 30 }

export interface TimeBucket { key: string; start: string; sessions: number; messages: number }
export interface SignTrend { sign: string; uses: number; previousUses: number; averageConfidence: number | null }

export interface UsageStats {
  sessionCount: number
  messageCount: number
  averageDurationSeconds: number | null
  averageConfidence: number | null
  scoredMessageCount: number
  sources: { signed: number; phrase: number; spoken: number; typed: number }
  bands: Record<ConfidenceBand, number>
  corrections: number
  // Per day for 7/30 days, per week (Monday start) for all time.
  overTime: { unit: 'day' | 'week'; buckets: TimeBucket[] }
  // Messages per hour of day, 0–23, local time.
  byHour: number[]
  // Most recognized signs in the range, with uses in the period before it.
  topSigns: SignTrend[]
  topPhrases: { text: string; uses: number }[]
}

const DAY = 86_400_000

function startOfDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

function startOfWeek(date: Date): Date {
  const d = startOfDay(date)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

function dayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${m}-${d}`
}

function time(iso: string): number {
  const value = new Date(iso).getTime()
  return Number.isNaN(value) ? NaN : value
}

// The first moment inside the range (inclusive), or null for all time.
export function rangeStart(range: StatsRange, now: Date): Date | null {
  if (range === 'all') return null
  const start = startOfDay(now)
  start.setDate(start.getDate() - (STATS_RANGE_DAYS[range] - 1))
  return start
}

export function sessionsInRange(sessions: SavedSession[], range: StatsRange, now: Date): SavedSession[] {
  const start = rangeStart(range, now)
  return sessions.filter(s => {
    const at = time(s.startedAt)
    if (Number.isNaN(at)) return false
    return start === null || at >= start.getTime()
  })
}

function count<T>(items: T[]): Map<T, number> {
  const counts = new Map<T, number>()
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1)
  return counts
}

function signText(text: string): string {
  return text.trim().toUpperCase()
}

export function computeUsageStats(all: SavedSession[], range: StatsRange, now: Date = new Date()): UsageStats {
  const sessions = sessionsInRange(all, range, now)
  const messages = sessions.flatMap(s => s.messages ?? [])

  const sources = { signed: 0, phrase: 0, spoken: 0, typed: 0 }
  for (const m of messages) {
    if (m.source === 'sign') sources.signed += 1
    else if (m.source === 'phrase') sources.phrase += 1
    else if (m.typed) sources.typed += 1
    else sources.spoken += 1
  }

  // Recognition: only signed messages that carry a model score.
  const signed = messages.filter(m => m.source === 'sign')
  const scored = signed.filter((m): m is typeof m & { confidence: number } => typeof m.confidence === 'number')
  const bands: Record<ConfidenceBand, number> = { sure: 0, unsure: 0, low: 0 }
  scored.forEach(m => { bands[confidenceBand(m.confidence)] += 1 })
  const averageConfidence = scored.length
    ? Math.round(scored.reduce((sum, m) => sum + m.confidence, 0) / scored.length)
    : null

  const durations = sessions.map(s => s.durationSeconds).filter(n => Number.isFinite(n) && n >= 0)
  const averageDurationSeconds = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null

  // Over time.
  const unit: 'day' | 'week' = range === 'all' ? 'week' : 'day'
  const buckets: TimeBucket[] = []
  if (unit === 'day') {
    const start = rangeStart(range, now)!
    for (let i = 0; i < STATS_RANGE_DAYS[range as '7d' | '30d']; i++) {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      buckets.push({ key: dayKey(d), start: d.toISOString(), sessions: 0, messages: 0 })
    }
  } else if (sessions.length) {
    const first = startOfWeek(new Date(Math.min(...sessions.map(s => time(s.startedAt)))))
    const last = startOfWeek(now)
    for (let d = new Date(first); d <= last; d.setDate(d.getDate() + 7)) {
      buckets.push({ key: dayKey(d), start: new Date(d).toISOString(), sessions: 0, messages: 0 })
    }
  }
  const byKey = new Map(buckets.map(b => [b.key, b]))
  for (const s of sessions) {
    const at = new Date(time(s.startedAt))
    const bucket = byKey.get(dayKey(unit === 'day' ? startOfDay(at) : startOfWeek(at)))
    if (bucket) { bucket.sessions += 1; bucket.messages += (s.messages ?? []).length }
  }

  // Hour of day.
  const byHour = Array.from({ length: 24 }, () => 0)
  for (const m of messages) {
    const at = time(m.timestamp)
    if (!Number.isNaN(at)) byHour[new Date(at).getHours()] += 1
  }

  // Sign trends: this range against the same length just before it.
  const start = rangeStart(range, now)
  let previous: SavedSession[] = []
  if (start) {
    const prevStart = start.getTime() - STATS_RANGE_DAYS[range as '7d' | '30d'] * DAY
    previous = all.filter(s => { const at = time(s.startedAt); return at >= prevStart && at < start.getTime() })
  }
  const previousCounts = count(previous.flatMap(s => s.messages ?? []).filter(m => m.source === 'sign').map(m => signText(m.text)))
  const signCounts = count(signed.map(m => signText(m.text)))
  const topSigns: SignTrend[] = [...signCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([sign, uses]) => {
      const withScore = scored.filter(m => signText(m.text) === sign)
      return {
        sign,
        uses,
        previousUses: previousCounts.get(sign) ?? 0,
        averageConfidence: withScore.length ? Math.round(withScore.reduce((a, m) => a + m.confidence, 0) / withScore.length) : null,
      }
    })

  // Phrases: what sessions recorded as used, falling back to phrase messages.
  const phraseTexts = sessions.flatMap(s => (s.phrasesUsed?.length ? s.phrasesUsed : (s.messages ?? []).filter(m => m.source === 'phrase').map(m => m.text)))
  const phraseCounts = new Map<string, { text: string; uses: number }>()
  for (const text of phraseTexts) {
    const key = text.trim().toLowerCase()
    const entry = phraseCounts.get(key) ?? { text: text.trim(), uses: 0 }
    entry.uses += 1
    phraseCounts.set(key, entry)
  }
  const topPhrases = [...phraseCounts.values()].sort((a, b) => b.uses - a.uses || a.text.localeCompare(b.text)).slice(0, 8)

  return {
    sessionCount: sessions.length,
    messageCount: messages.length,
    averageDurationSeconds,
    averageConfidence,
    scoredMessageCount: scored.length,
    sources,
    bands,
    corrections: signed.filter(m => m.correctedFrom).length,
    overTime: { unit, buckets },
    byHour,
    topSigns,
    topPhrases,
  }
}
