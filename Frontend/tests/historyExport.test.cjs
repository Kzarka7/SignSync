const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { IDBFactory } = require('fake-indexeddb')
const load = require('../scripts/loadTypeScript.cjs')

const recordings = load('src/services/liveRecordings.ts', { indexedDB: new IDBFactory() })
const { sessionExport } = load('src/services/liveExport.ts')
const plain = value => JSON.parse(JSON.stringify(value))
const report = n => ({ format: 'signsync-continuous-diagnostics', summary: { frameCount: n }, frames: Array(n).fill(0) })
const session = { id: 's1', sessionName: 'Clinic visit / 1', conversationType: 'school', startedAt: 'a', endedAt: 'b', durationSeconds: 3,
  messages: [{ id: 'm', text: 'Hello.' }], phrasesUsed: [], avgConfidence: null }

test('History export in Developer mode is the top bar file with the session details', () => {
  const full = sessionExport(report(2), session)
  assert.equal(full.name, 'signsync-camera-diagnostics-live-clinic-visit-1-s1.json')
  const { messages, ...details } = session
  assert.deepEqual(JSON.parse(full.json), { ...report(2), liveMessages: messages, session: details })
  for (const none of [null, report(0)]) {
    const only = sessionExport(none, session)
    assert.equal(only.name, 'signsync-conversation-only-clinic-visit-1-s1.json')
    assert.equal(only.hasMovement, false)
    assert.deepEqual(JSON.parse(only.json), session)
  }
})

test('recordings: saved, replaced, deleted with the session, pruned and capped at the newest', async () => {
  await recordings.saveLiveRecording('a', report(1), 1)
  await recordings.saveLiveRecording('a', report(2), 2)
  assert.deepEqual(plain(await recordings.getLiveRecording('a')), report(2))
  assert.equal(await recordings.getLiveRecording('missing'), null)
  await recordings.saveLiveRecording('b', report(1), 3)
  await recordings.deleteLiveRecording('a')
  assert.equal(await recordings.getLiveRecording('a'), null)
  await recordings.saveLiveRecording('c', report(1), 4)
  await recordings.pruneLiveRecordings(new Set(['c']))
  assert.equal(await recordings.getLiveRecording('b'), null)
  assert.ok(await recordings.getLiveRecording('c'))
  for (let i = 0; i < recordings.KEEP; i++) await recordings.saveLiveRecording(`n${i}`, report(1), 10 + i)
  assert.equal(await recordings.getLiveRecording('c'), null)
  assert.ok(await recordings.getLiveRecording('n0'))
  await recordings.clearLiveRecordings()
  assert.equal(await recordings.getLiveRecording('n5'), null)
})

test('recordings are kept only in Developer mode, and every History delete removes them', () => {
  const live = fs.readFileSync('src/pages/LiveConversationPage.tsx', 'utf8')
  assert.match(live, /const report = developerMode \? capture\.diagnosticsReport\(\) : null/)
  const sync = fs.readFileSync('src/services/historySync.ts', 'utf8')
  assert.match(sync, /deleteLiveRecording\(id\)/)
  assert.match(sync, /clearLiveRecordings\(\)/)
  assert.match(sync, /pruneLiveRecordings\(/)
  assert.match(fs.readFileSync('src/pages/PrivacyPage.tsx', 'utf8'), /not saved unless Developer mode is on/)
})
