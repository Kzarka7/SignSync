const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

const privacy = load('src/services/privacy.ts')

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
  }
}

const saved = () => memoryStorage({
  'daloy:session-history': JSON.stringify([{ id: 's1' }, { id: 's2' }]),
  'daloy:sign-corrections': JSON.stringify([{ messageId: 'm1' }]),
  'daloy:session-history-pending': JSON.stringify({ upserts: [], deletes: [], cleared: false }),
  'daloy:session-id': 's3',
  'daloy:app-settings': JSON.stringify({ largeText: true }),
  'daloy:learn-progress': JSON.stringify({ HELLO: { passedAt: 'x' } }),
  'signsync.speechOutputSettings': JSON.stringify({ rate: 1.2 }),
  'daloy:dataset-sequences': '[1]',
})

test('counts and export cover history, corrections and settings only', () => {
  const storage = saved()
  assert.deepEqual({ ...privacy.localCounts(storage) }, { sessions: 2, corrections: 1 })
  const exported = privacy.exportMyData(storage, new Date('2026-12-08T10:00:00Z'))
  assert.equal(exported.schema, 'signsync-my-data/v1')
  assert.equal(exported.exportedAt, '2026-12-08T10:00:00.000Z')
  assert.equal(exported.sessions.length, 2)
  assert.equal(exported.signCorrections.length, 1)
  assert.deepEqual(Object.keys(exported.settings).sort(), ['daloy:app-settings', 'daloy:learn-progress', 'signsync.speechOutputSettings'])
  assert.ok(!JSON.stringify(exported).includes('dataset-sequences'))
})

test('broken JSON in storage counts as empty instead of throwing', () => {
  const storage = memoryStorage({ 'daloy:session-history': '{oops', 'daloy:sign-corrections': '"text"' })
  assert.deepEqual({ ...privacy.localCounts(storage) }, { sessions: 0, corrections: 0 })
})

test('delete: clears locally, keeps the sync queue, reports a confirmed server delete', async () => {
  const storage = saved()
  const calls = []
  let cleared = 0
  const result = await privacy.deleteConversationData({
    storage, baseUrl: 'http://api', clearSynced: () => { cleared++ },
    fetch: async (url, init) => { calls.push([url, init?.method]); return { ok: true, json: async () => ({}) } },
  })
  assert.equal(result.server, 'deleted')
  assert.equal(cleared, 1)
  assert.deepEqual(calls, [['http://api/data', 'DELETE']])
  for (const key of privacy.CONVERSATION_KEYS) assert.equal(storage.getItem(key), null)
  assert.notEqual(storage.getItem('daloy:session-history-pending'), null)
  assert.notEqual(storage.getItem('daloy:app-settings'), null)
  assert.notEqual(storage.getItem('daloy:dataset-sequences'), null)
})

test('delete while the server is down is reported as pending', async () => {
  for (const fetch of [async () => { throw new TypeError('offline') }, async () => ({ ok: false, json: async () => ({}) })]) {
    const result = await privacy.deleteConversationData({ storage: saved(), baseUrl: 'http://api', clearSynced: () => {}, fetch })
    assert.equal(result.server, 'pending')
  }
})

test('server counts: numbers when reachable, null otherwise', async () => {
  const ok = await privacy.serverCounts('http://api', async () => ({ ok: true, json: async () => ({ sessions: 4, corrections: 2 }) }))
  assert.deepEqual({ ...ok }, { sessions: 4, corrections: 2 })
  const withBackups = await privacy.serverCounts('http://api', async () => ({ ok: true, json: async () => ({ sessions: 1, corrections: 0, backups: 3 }) }))
  assert.deepEqual({ ...withBackups }, { sessions: 1, corrections: 0, backups: 3 })
  assert.equal(await privacy.serverCounts('http://api', async () => { throw new Error('down') }), null)
  assert.equal(await privacy.serverCounts('http://api', async () => ({ ok: true, json: async () => ({ sessions: 'x' }) })), null)
})

test('reset removes settings and learning progress but keeps history and developer data', () => {
  const storage = saved()
  privacy.resetPreferences(storage)
  for (const key of privacy.PREFERENCE_KEYS) assert.equal(storage.getItem(key), null)
  assert.notEqual(storage.getItem('daloy:session-history'), null)
  assert.notEqual(storage.getItem('daloy:dataset-sequences'), null)
})
