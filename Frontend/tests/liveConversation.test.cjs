const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

// The running Live conversation outside the page (src/services/liveConversation.ts): kept across
// navigation and reloads, saved to History on every way out, and the leave guard's decision.
const { createLiveConversationStore, completedSession, shouldGuardLeave, recoverUnsavedConversation } = load('src/services/liveConversation.ts')

function memoryStorage() {
  const items = new Map()
  return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: key => items.delete(key), items }
}
const message = (id, text, extra = {}) => ({ id, sessionId: 's1', source: 'sign', text, timestamp: `2026-12-14T11:4${id}:00.000Z`, ...extra })
const meta = { sessionName: 'Registrar', conversationType: 'school', cameraCheck: null }

test('the store keeps one session\'s messages and survives a reload through storage', () => {
  const storage = memoryStorage()
  const store = createLiveConversationStore(storage)
  assert.deepEqual([...store.messages('s1')], [])
  store.describe('s1', meta, 1000)
  store.save('s1', [message(1, 'Hello.')])
  assert.equal(store.messages('s1').length, 1)
  assert.deepEqual([...store.messages('s2')], [], 'a new session starts empty')
  const reloaded = createLiveConversationStore(storage)
  assert.deepEqual(JSON.parse(JSON.stringify(reloaded.peek())), { sessionId: 's1', messages: [message(1, 'Hello.')], meta, startedAt: 1000 })
  reloaded.save('s2', [message(2, 'Yes.')])
  assert.equal(reloaded.peek().meta, undefined, 'a new session does not keep the old one\'s details')
  reloaded.clear()
  assert.equal(storage.items.size, 0)
  assert.equal(createLiveConversationStore(storage).peek(), null)
})

test('a broken or missing storage never breaks Live', () => {
  const broken = { getItem: () => '{not json', setItem: () => { throw new Error('full') }, removeItem: () => {} }
  const store = createLiveConversationStore(broken)
  store.save('s1', [message(1, 'Hello.')])
  assert.equal(store.messages('s1').length, 1, 'kept in memory')
  const none = createLiveConversationStore(null)
  none.save('s1', [message(1, 'Hello.')])
  assert.equal(none.messages('s1').length, 1)
})

test('every way out saves the same History record as End conversation', () => {
  const messages = [message(1, 'Hello.', { confidence: 90 }), message(2, 'Please wait.', { source: 'phrase' }), message(3, 'Yes.', { confidence: 81 })]
  const session = completedSession({ sessionId: 's1', startedAtMs: Date.parse('2026-12-14T11:40:00Z'), endedAtMs: Date.parse('2026-12-14T11:45:30Z'), messages, meta })
  assert.equal(session.id, 's1')
  assert.equal(session.sessionName, 'Registrar')
  assert.equal(session.durationSeconds, 330)
  assert.equal(session.avgConfidence, 86)
  assert.deepEqual([...session.phrasesUsed], ['Please wait.'])
  assert.equal(session.messages.length, 3)
  assert.equal(completedSession({ sessionId: 's', startedAtMs: 0, endedAtMs: 0, messages: [], meta: { ...meta, sessionName: ' ' } }).sessionName, 'Untitled session')
  assert.equal(completedSession({ sessionId: 's', startedAtMs: 0, endedAtMs: 0, messages: [], meta }).avgConfidence, null)
})

test('leaving Live asks first while a conversation runs, except when the page itself ends it', () => {
  assert.equal(shouldGuardLeave({ active: true, ending: false, from: '/live', to: '/history' }), true)
  assert.equal(shouldGuardLeave({ active: true, ending: false, from: '/live', to: '/setup' }), true, 'browser back to Setup')
  assert.equal(shouldGuardLeave({ active: true, ending: true, from: '/live', to: '/summary/s1' }), false, 'End conversation')
  assert.equal(shouldGuardLeave({ active: false, ending: false, from: '/live', to: '/history' }), false)
  assert.equal(shouldGuardLeave({ active: true, ending: false, from: '/live', to: '/live' }), false, 'same page')
})

test('a conversation left in storage (tab closed or crashed) is saved to History on the next load', () => {
  const storage = memoryStorage()
  const store = createLiveConversationStore(storage)
  store.describe('s1', meta, Date.parse('2026-12-14T11:40:00Z'))
  store.save('s1', [message(1, 'Hello.'), message(5, 'Yes.')])
  const saved = []
  const next = createLiveConversationStore(storage)
  const session = recoverUnsavedConversation(next, s => saved.push(s))
  assert.equal(saved.length, 1)
  assert.equal(session.id, 's1')
  assert.equal(session.endedAt, '2026-12-14T11:45:00.000Z', 'ends at its last message')
  assert.equal(session.durationSeconds, 300)
  assert.equal(next.peek(), null, 'saved once')
  assert.equal(recoverUnsavedConversation(next, s => saved.push(s)), null)
  // Nothing signed or said: nothing to save.
  const empty = createLiveConversationStore(memoryStorage())
  empty.describe('s2', meta, 0)
  assert.equal(recoverUnsavedConversation(empty, s => saved.push(s)), null)
  assert.equal(saved.length, 1)
})
