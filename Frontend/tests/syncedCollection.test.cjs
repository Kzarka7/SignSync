const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

const { createSyncedCollection, mergeById } = load('src/services/sync/syncedCollection.ts')
const plain = value => JSON.parse(JSON.stringify(value))

function memoryStorage() {
  const data = new Map()
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) }
}

// A fake /api/items backend; `online` toggles network failure.
function fakeServer(initial = []) {
  const items = new Map(initial.map(item => [item.id, item]))
  const calls = []
  const server = { items, calls, online: true }
  server.fetch = async (url, init = {}) => {
    const method = init.method ?? 'GET'
    calls.push(`${method} ${url.replace('http://api.test/api', '')}`)
    if (!server.online) throw new TypeError('Failed to fetch')
    const id = decodeURIComponent(url.split('/items')[1]?.slice(1) ?? '')
    if (method === 'GET') return { ok: true, status: 200, json: async () => [...items.values()] }
    if (method === 'PUT') { items.set(id, JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({}) } }
    if (method === 'DELETE' && id) { items.delete(id); return { ok: true, status: 204, json: async () => null } }
    if (method === 'DELETE') { items.clear(); return { ok: true, status: 204, json: async () => null } }
    throw Error('unexpected ' + method)
  }
  return server
}

function setup(server, localItems = []) {
  let local = [...localItems]
  let changes = 0
  const storage = memoryStorage()
  const collection = createSyncedCollection({
    path: '/items', pendingKey: 'pending', idOf: item => item.id,
    isNewer: (a, b) => a.v > b.v,
    local: { read: () => local, replace: items => { local = [...items] } },
    baseUrl: () => 'http://api.test/api/', fetch: server.fetch, storage, onChange: () => changes++,
  })
  return {
    collection, storage,
    local: () => plain(local).sort((a, b) => a.id.localeCompare(b.id)),
    setLocal: items => { local = [...items] },
    changes: () => changes,
  }
}

test('mergeById keeps the newer copy, uploads local-only or newer items, and skips pending deletes', () => {
  const local = [{ id: 'a', v: 2 }, { id: 'b', v: 1 }, { id: 'd', v: 1 }]
  const remote = [{ id: 'a', v: 1 }, { id: 'b', v: 3 }, { id: 'c', v: 1 }, { id: 'x', v: 1 }]
  const { merged, toUpload } = mergeById(local, remote, i => i.id, (a, b) => a.v > b.v, new Set(['x']))
  assert.deepEqual(plain(merged).sort((a, b) => a.id.localeCompare(b.id)),
    [{ id: 'a', v: 2 }, { id: 'b', v: 3 }, { id: 'c', v: 1 }, { id: 'd', v: 1 }])
  assert.deepEqual(plain(toUpload), [{ id: 'a', v: 2 }, { id: 'd', v: 1 }])
})

test('first sync uploads data saved before the server existed and pulls server-only items', async () => {
  const server = fakeServer([{ id: 'remote', v: 1 }])
  const app = setup(server, [{ id: 'old', v: 1 }])
  const result = await app.collection.sync()
  assert.equal(result.online, true)
  assert.deepEqual(app.local(), [{ id: 'old', v: 1 }, { id: 'remote', v: 1 }])
  assert.deepEqual([...server.items.keys()].sort(), ['old', 'remote'])
  assert.ok(app.changes() > 0)
})

test('saves made offline are queued and sent on the next sync', async () => {
  const server = fakeServer()
  const app = setup(server)
  server.online = false
  app.setLocal([{ id: 'a', v: 1 }])
  await app.collection.saved({ id: 'a', v: 1 })
  assert.deepEqual(plain(app.collection.pending()).upserts, ['a'])
  assert.equal((await app.collection.sync()).online, false)
  assert.deepEqual(app.local(), [{ id: 'a', v: 1 }], 'local copy is untouched while offline')
  server.online = true
  assert.equal((await app.collection.sync()).online, true)
  assert.deepEqual(plain(server.items.get('a')), { id: 'a', v: 1 })
  assert.deepEqual(plain(app.collection.pending()), { upserts: [], deletes: [], cleared: false })
})

test('an offline delete is replayed and the item does not come back from the server', async () => {
  const server = fakeServer([{ id: 'a', v: 1 }, { id: 'b', v: 1 }])
  const app = setup(server, [{ id: 'a', v: 1 }, { id: 'b', v: 1 }])
  server.online = false
  app.setLocal([{ id: 'b', v: 1 }])
  await app.collection.removed('a')
  assert.deepEqual(plain(app.collection.pending()).deletes, ['a'])
  server.online = true
  await app.collection.sync()
  assert.deepEqual([...server.items.keys()], ['b'])
  assert.deepEqual(app.local(), [{ id: 'b', v: 1 }])
})

test('an offline clear is replayed before newer saves', async () => {
  const server = fakeServer([{ id: 'a', v: 1 }])
  const app = setup(server, [{ id: 'a', v: 1 }])
  server.online = false
  app.setLocal([])
  await app.collection.cleared()
  app.setLocal([{ id: 'n', v: 1 }])
  await app.collection.saved({ id: 'n', v: 1 })
  server.online = true
  await app.collection.sync()
  assert.deepEqual([...server.items.keys()], ['n'])
  const order = server.calls.filter(call => !call.startsWith('GET'))
  assert.ok(order.lastIndexOf('DELETE /items') < order.lastIndexOf('PUT /items/n'), order.join(', '))
})

test('a request the server rejects (4xx) is not retried forever', async () => {
  const server = fakeServer()
  server.fetch = async () => ({ ok: false, status: 422, json: async () => ({}) })
  const app = setup(server, [{ id: 'bad', v: 1 }])
  await app.collection.saved({ id: 'bad', v: 1 })
  assert.deepEqual(plain(app.collection.pending()).upserts, [])
})

test('ids are URL-encoded and concurrent syncs share one run', async () => {
  const server = fakeServer()
  const app = setup(server, [{ id: 'session 1/x', v: 1 }])
  await Promise.all([app.collection.sync(), app.collection.sync()])
  assert.equal(server.calls.filter(call => call === 'GET /items').length, 1)
  assert.ok(server.calls.includes('PUT /items/session%201%2Fx'), server.calls.join(', '))
})

test('an item deleted on the server (410) is dropped locally instead of uploaded again', async () => {
  const server = fakeServer()
  const deletedElsewhere = new Set(['old'])
  const realFetch = server.fetch
  server.fetch = async (url, init = {}) => {
    if ((init.method ?? 'GET') === 'PUT' && deletedElsewhere.has(decodeURIComponent(url.split('/items/')[1]))) {
      server.calls.push(`PUT ${url.replace('http://api.test/api', '')} -> 410`)
      return { ok: false, status: 410, json: async () => ({}) }
    }
    return realFetch(url, init)
  }
  const browser = setup(server, [{ id: 'old', v: 1 }, { id: 'new', v: 1 }])
  const result = await browser.collection.sync()
  assert.equal(result.online, true)
  assert.deepEqual(browser.local(), [{ id: 'new', v: 1 }])
  assert.deepEqual([...server.items.keys()], ['new'])
  assert.deepEqual(plain(browser.collection.pending()), { upserts: [], deletes: [], cleared: false })
  // A later sync does not try the deleted item again.
  server.calls.length = 0
  await browser.collection.sync()
  assert.ok(!server.calls.some(call => call.includes('/items/old')))
})
