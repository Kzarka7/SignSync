const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

const same = (actual, expected) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected)
const messages = load('src/services/landmarks/liveMessages.ts')
const prefs = load('src/services/appPreferences.ts')

test('backend and socket failures read as a connection problem', () => {
  for (const raw of ['Error: Candidate disconnected. Start a new run.', 'Candidate loading timed out. Check the backend and start a new run.',
    'Cannot reach recognition. Start the live backend, then reconnect.', 'Diagnostics connection closed. Start a new run.']) {
    const result = messages.friendlyRecognitionError(raw)
    assert.equal(result.kind, 'connection', raw)
    assert.match(result.message, /backend is running/)
  }
  assert.equal(messages.friendlyRecognitionError('Error: Candidate disconnected.').detail, 'Candidate disconnected.')
})

test('model mismatch, interruptions and unknown errors get their own text', () => {
  assert.equal(messages.friendlyRecognitionError('Backend mismatch: the recognition lab requires graph-diagnostics v1.').kind, 'mismatch')
  assert.equal(messages.friendlyRecognitionError('Recognition interrupted. Start again.').kind, 'interrupted')
  same(messages.friendlyRecognitionError('Weird'), { kind: 'other', detail: 'Weird', message: 'Recognition stopped: Weird' })
})

test('live status text is plain language and keeps sign labels', () => {
  assert.match(messages.friendlyLiveStatus('UNCERTAIN'), /sign it again/)
  assert.equal(messages.friendlyLiveStatus('IDLE'), 'Ready. Start signing.')
  assert.equal(messages.friendlyLiveStatus('IDLE MOVEMENT'), 'Ready. Start signing.')
  assert.equal(messages.friendlyLiveStatus('Tracking interrupted'), 'Hands left the camera view.')
  assert.equal(messages.friendlyLiveStatus('PREVIEW · THANK YOU'), 'Seeing THANK YOU…')
  assert.equal(messages.friendlyLiveStatus('CONFIRMED · HELLO'), 'Recognized HELLO')
  assert.equal(messages.friendlyLiveStatus('Loading model…'), 'Loading model…')
})

test('health URL drops the /api suffix', () => {
  assert.equal(messages.healthUrl('http://localhost:8000/api'), 'http://localhost:8000/health')
  assert.equal(messages.healthUrl('http://192.168.1.5:8000/api/'), 'http://192.168.1.5:8000/health')
  assert.equal(messages.healthUrl('https://example.test'), 'https://example.test/health')
})

test('app preferences default off, ignore bad values and round-trip', () => {
  const data = new Map()
  const storage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
  same(prefs.readAppPreferences(storage), { highContrast: false, largeText: false, developerMode: false, language: 'en', avatar3d: true, avatarSpeed: 1, livePanelOpacity: 90, touchKeyboard: 'auto' })
  storage.setItem(prefs.APP_SETTINGS_KEY, JSON.stringify({ largeText: true, developerMode: 'yes', avatarSpeed: 3 }))
  same(prefs.readAppPreferences(storage), { highContrast: false, largeText: true, developerMode: false, language: 'en', avatar3d: true, avatarSpeed: 1, livePanelOpacity: 90, touchKeyboard: 'auto' })
  prefs.writeAppPreferences({ highContrast: true, largeText: false, developerMode: true, language: 'fil', avatar3d: false, avatarSpeed: 0.75, livePanelOpacity: 70, touchKeyboard: 'off' }, storage)
  same(prefs.readAppPreferences(storage), { highContrast: true, largeText: false, developerMode: true, language: 'fil', avatar3d: false, avatarSpeed: 0.75, livePanelOpacity: 70, touchKeyboard: 'off' })
  storage.setItem(prefs.APP_SETTINGS_KEY, '{oops')
  same(prefs.readAppPreferences(storage), { highContrast: false, largeText: false, developerMode: false, language: 'en', avatar3d: true, avatarSpeed: 1, livePanelOpacity: 90, touchKeyboard: 'auto' })
})
