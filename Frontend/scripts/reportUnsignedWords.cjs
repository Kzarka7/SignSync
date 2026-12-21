// Which reply words the avatar cannot sign, and how often ("2026-12-17 Live Function Improvement Plan", E4).
// The words to add signs for first, from real replies.
//
//   node scripts/reportUnsignedWords.cjs [history.json ... | signsync.sqlite3] [--json out.json]
//
// Input: History exports (one session, a list of sessions, or { sessions: [...] }), or the backend database
// (default: Backend/data/signsync.sqlite3, opened read-only, so the backend can keep running).
// Every staff reply (speech, typed or quick phrase) is turned into signs again with today's rules
// (textToGlosses.ts), so sessions saved before the rules changed count the same way. Two lists:
//   - unsigned: words with no sign that the avatar skips;
//   - fingerspelled: names and short words the avatar spells (plan E4), worth a sign if frequent.
// Local developer tooling: reads, changes nothing.
const fs = require('node:fs')
const path = require('node:path')
const loadTypeScript = require('./loadTypeScript.cjs')

const ROOT = path.resolve(__dirname, '..')
const DEFAULT_DB = path.resolve(ROOT, '..', 'Backend', 'data', 'signsync.sqlite3')

function readSessions(file) {
  if (/\.sqlite3?$|\.db$/.test(file)) {
    const { DatabaseSync } = require('node:sqlite')
    const db = new DatabaseSync(file, { readOnly: true })
    try { return db.prepare('SELECT payload FROM history_sessions ORDER BY started_at ASC').all().map(row => JSON.parse(row.payload)) }
    finally { db.close() }
  }
  const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  if (Array.isArray(data)) return data
  if (Array.isArray(data.sessions)) return data.sessions
  return Array.isArray(data.messages) ? [data] : []
}

function summarize(sessions, textToGlosses) {
  const unsigned = new Map(), spelled = new Map()
  let replies = 0, words = 0
  const add = (map, word, session) => {
    const entry = map.get(word) ?? { word, count: 0, sessions: new Set() }
    entry.count++
    entry.sessions.add(session)
    map.set(word, entry)
  }
  for (const session of sessions) {
    for (const message of session.messages ?? []) {
      if (message.source === 'sign' || typeof message.text !== 'string' || !message.text.trim()) continue
      replies++
      for (const token of textToGlosses(message.text)) {
        words++
        if (token.kind === 'word') add(unsigned, token.text, session.id)
        else if (token.kind === 'fingerspell') add(spelled, token.text.toLowerCase(), session.id)
      }
    }
  }
  const list = map => [...map.values()].sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .map(entry => ({ word: entry.word, count: entry.count, sessions: entry.sessions.size }))
  return { sessions: sessions.length, replies, words, unsigned: list(unsigned), fingerspelled: list(spelled) }
}

function table(title, rows) {
  if (!rows.length) return `${title}: none`
  return [`${title} (${rows.length} words)`, '  count  sessions  word',
    ...rows.map(row => `  ${String(row.count).padStart(5)}  ${String(row.sessions).padStart(8)}  ${row.word}`)].join('\n')
}

if (require.main === module) {
  const args = process.argv.slice(2)
  const jsonAt = args.indexOf('--json')
  const out = jsonAt >= 0 ? args.splice(jsonAt, 2)[1] : null
  const files = args.length ? args : [DEFAULT_DB]
  const sessions = files.flatMap(readSessions)
  const { textToGlosses } = loadTypeScript(path.join(ROOT, 'src', 'services', 'signs', 'textToGlosses.ts'))
  const summary = summarize(sessions, textToGlosses)
  console.log(`${summary.sessions} sessions, ${summary.replies} replies, ${summary.words} words and signs`)
  console.log(table('Words with no sign (skipped)', summary.unsigned))
  console.log(table('Fingerspelled (names and short words)', summary.fingerspelled))
  if (out) fs.writeFileSync(out, JSON.stringify(summary, null, 2))
}

module.exports = { readSessions, summarize }
