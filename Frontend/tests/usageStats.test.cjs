const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

const { computeUsageStats } = load('src/services/usageStats.ts')
const plain = v => JSON.parse(JSON.stringify(v))

const NOW = new Date(2026, 11, 13, 15, 0) // Sun 13 Dec 2026, 15:00 local

function at(day, hour = 10) { return new Date(2026, 11, day, hour, 0).toISOString() }

function session(id, day, messages, extra = {}) {
  return {
    id, sessionName: id, conversationType: 'school', startedAt: at(day), endedAt: at(day, 11),
    durationSeconds: 300, phrasesUsed: [], avgConfidence: null,
    messages: messages.map((m, i) => ({ id: `${id}-${i}`, sessionId: id, timestamp: at(day, m.hour ?? 10), text: 'HELLO', ...m })),
    ...extra,
  }
}

test('no saved sessions: zeros and nulls, never invented numbers', () => {
  const s = computeUsageStats([], '30d', NOW)
  assert.equal(s.sessionCount, 0)
  assert.equal(s.messageCount, 0)
  assert.equal(s.averageConfidence, null)
  assert.equal(s.averageDurationSeconds, null)
  assert.equal(s.overTime.buckets.length, 30)
  assert.deepEqual(plain(s.topSigns), [])
  assert.equal(computeUsageStats([], 'all', NOW).overTime.buckets.length, 0)
})

test('one session: sources, bands, hours and phrases', () => {
  const s = computeUsageStats([session('a', 12, [
    { source: 'sign', text: 'hello', confidence: 95, hour: 9 },
    { source: 'sign', text: 'HELLO', confidence: 70, hour: 9 },
    { source: 'sign', text: 'THANK YOU', confidence: 40, hour: 10, correctedFrom: 'SORRY' },
    { source: 'phrase', text: 'Please wait' },
    { source: 'speech', text: 'hi' },
    { source: 'speech', text: 'typed', typed: true },
  ], { phrasesUsed: ['Please wait'] })], '7d', NOW)
  assert.equal(s.sessionCount, 1)
  assert.equal(s.messageCount, 6)
  assert.deepEqual(plain(s.sources), { signed: 3, phrase: 1, spoken: 1, typed: 1 })
  assert.deepEqual(plain(s.bands), { sure: 1, unsure: 1, low: 1 })
  assert.equal(s.averageConfidence, 68)
  assert.equal(s.corrections, 1)
  assert.equal(s.byHour[9], 2)
  assert.equal(s.topSigns[0].sign, 'HELLO')
  assert.equal(s.topSigns[0].uses, 2)
  assert.deepEqual(plain(s.topPhrases), [{ text: 'Please wait', uses: 1 }])
  assert.equal(s.overTime.buckets.length, 7)
  assert.equal(s.overTime.buckets[5].sessions, 1) // 12 Dec is the 6th of 7 days
})

test('signs without confidence are counted but not scored', () => {
  const s = computeUsageStats([session('a', 13, [{ source: 'sign' }, { source: 'phrase', text: 'Hi' }])], '7d', NOW)
  assert.equal(s.sources.signed, 1)
  assert.equal(s.averageConfidence, null)
  assert.equal(s.scoredMessageCount, 0)
  assert.equal(s.topSigns[0].averageConfidence, null)
  // No phrasesUsed recorded: phrase messages count instead.
  assert.deepEqual(plain(s.topPhrases), [{ text: 'Hi', uses: 1 }])
})

test('date range filters every number; trends compare with the period before', () => {
  const sessions = [
    session('old', 1, [{ source: 'sign', confidence: 90 }, { source: 'sign', confidence: 90 }]),
    session('new', 10, [{ source: 'sign', confidence: 90 }]),
    session('bad-date', 10, [], { startedAt: 'not a date' }),
  ]
  const week = computeUsageStats(sessions, '7d', NOW)
  assert.equal(week.sessionCount, 1)
  assert.equal(week.topSigns[0].uses, 1)
  assert.equal(week.topSigns[0].previousUses, 2)
  const all = computeUsageStats(sessions, 'all', NOW)
  assert.equal(all.sessionCount, 2)
  assert.equal(all.overTime.unit, 'week')
  assert.equal(all.overTime.buckets.reduce((n, b) => n + b.sessions, 0), 2)
})
