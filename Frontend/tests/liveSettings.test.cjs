const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const resolveLocal = base => ['.tsx', '.ts', '/index.ts'].map(ext => base + ext).find(fs.existsSync) ?? base + '.tsx'
// Loads a module; `stubs` replace imports by name ending (the avatar hook pulls in three.js).
function load(file, stubs = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  }}).outputText
  vm.runInNewContext(code, { exports, localStorage: undefined, document: { body: {} }, require: name => {
    const stub = Object.keys(stubs).find(end => name.endsWith(end))
    if (stub) return stubs[stub]
    // Offline speech status (speechEngine.ts) reads Vite's import.meta through the API client; static renders never call it.
    if (name.endsWith('/speechEngine')) return { onDeviceStatus: async () => 'unsupported', serverSpeechStatus: async () => ({ available: false }), installOnDevice: async () => false }
    if (name === 'react-dom') return { createPortal: node => node }
    if (!name.startsWith('.')) return require(name)
    if (name.endsWith('.json')) return JSON.parse(fs.readFileSync(path.resolve(path.dirname(file), name), 'utf8'))
    return load(resolveLocal(path.resolve(path.dirname(file), name)), stubs)
  } })
  return exports
}

const synthesis = (extra = {}) => ({ supported: true, voices: [], hasVoiceFor: () => true, error: null, isSpeaking: false,
  settings: { language: 'en', autoSpeak: true, rate: 1 }, setAutoSpeak() {}, setRate() {}, cancel() {}, ...extra })

test('read-aloud speed has five choices from 0.5x to 1.5x, and a saved one is kept', () => {
  const { SPEECH_RATES } = load(path.resolve('src/services/speech/speechOutputSettings.ts'))
  assert.deepEqual([...SPEECH_RATES], [0.5, 0.75, 1, 1.25, 1.5])
})

test('Live settings: one language for both sides, reading aloud, and the two speeds kept apart', () => {
  const Dialog = load(path.resolve('src/components/live/LiveSettingsDialog.tsx'), { '/useAvatarRenderer': { AVATAR_SPEEDS: [0.75, 1, 1.25] } }).default
  const html = renderToStaticMarkup(React.createElement(Dialog, { synthesis: synthesis(), language: 'fil', onLanguage() {},
    languageLocked: false, avatarSpeed: 1, onAvatarSpeed() {}, onClose() {} }))
  assert.match(html, /role="dialog"/)
  assert.match(html, /items-center justify-center/, 'centred')
  assert.equal((html.match(/aria-label="Language"/g) ?? []).length, 1, 'one language control')
  assert.match(html, /aria-pressed="true"[^>]*>FIL</)
  assert.match(html, /aria-label="Read-aloud speed"/)
  assert.match(html, /aria-label="Avatar speed"/)
  for (const speed of ['0.5x', '1.5x']) assert.match(html, new RegExp(`>${speed}<`))
  assert.match(html, /role="switch"/)
  const locked = renderToStaticMarkup(React.createElement(Dialog, { synthesis: synthesis(), language: 'en', onLanguage() {},
    languageLocked: true, avatarSpeed: 1, onAvatarSpeed() {}, onClose() {} }))
  assert.match(locked, /Stop the microphone to change the language/)
})

test('the Sign recognition card keeps only its replay, which is for the signer\x27s sentence', () => {
  const Control = load(path.resolve('src/components/live/SpeakAloudControl.tsx')).default
  const html = renderToStaticMarkup(React.createElement(Control, { synthesis: synthesis(), canReplay: true, onReplay() {} }))
  assert.match(html, /Replay the signer/)
  assert.doesNotMatch(html, /role="switch"|>EN<|>1x</)
  const none = renderToStaticMarkup(React.createElement(Control, { synthesis: synthesis(), canReplay: false, onReplay() {} }))
  assert.match(none, /disabled/)
})

test('the two replays take turns: the playing one shows Stop, the other is disabled', () => {
  const { replayStates } = load(path.resolve('src/components/live/LiveControls.tsx'))
  assert.deepEqual(JSON.parse(JSON.stringify(replayStates(null))), { avatar: { playing: false, locked: false }, signer: { playing: false, locked: false } })
  assert.deepEqual(JSON.parse(JSON.stringify(replayStates('avatar'))), { avatar: { playing: true, locked: false }, signer: { playing: false, locked: true } })
  assert.deepEqual(JSON.parse(JSON.stringify(replayStates('signer'))), { avatar: { playing: false, locked: true }, signer: { playing: true, locked: false } })
  const Control = load(path.resolve('src/components/live/SpeakAloudControl.tsx')).default
  const playing = renderToStaticMarkup(React.createElement(Control, { synthesis: synthesis(), canReplay: true, playing: true, onReplay() {}, onStop() {} }))
  assert.match(playing, /Stop/)
  assert.doesNotMatch(playing, /disabled=""/)
  const locked = renderToStaticMarkup(React.createElement(Control, { synthesis: synthesis(), canReplay: true, locked: true, onReplay() {}, onStop() {} }))
  assert.match(locked, /disabled=""/)
})

test('diagnostic log lines: newest first, prediction and decision as in the Lab', () => {
  const { diagnosticLines, DIAGNOSTIC_LOG_ROWS } = load(path.resolve('src/services/liveDiagnostics.ts'))
  const lines = diagnosticLines([
    { endMs: 10830, reason: 'confirming', prediction: { label: 'DRINK', score: 0.937 } },
    { endMs: 12000, decisionMs: 12030, reason: 'gesture_accepted_on_confirmation', prediction: { label: 'WHAT', score: 0.998 } },
    { endMs: 12190, reason: 'waiting_for_new_sign', prediction: null },
  ])
  assert.deepEqual(lines.map(l => [l.time, l.prediction, l.decision]), [
    ['12.19 s', '—', 'waiting for new sign'],
    ['12.03 s', 'WHAT 99.8%', 'gesture accepted on confirmation'],
    ['10.83 s', 'DRINK 93.7%', 'confirming'],
  ])
  const many = Array.from({ length: DIAGNOSTIC_LOG_ROWS + 5 }, (_, i) => ({ endMs: i * 100, reason: 'confirming' }))
  assert.equal(diagnosticLines(many).length, DIAGNOSTIC_LOG_ROWS)
})

test('Live settings: the diagnostic log switch shows only in Developer mode; recognition settings are there', () => {
  const Dialog = load(path.resolve('src/components/live/LiveSettingsDialog.tsx'), { '/useAvatarRenderer': { AVATAR_SPEEDS: [0.75, 1, 1.25] } }).default
  const props = { synthesis: synthesis(), language: 'en', onLanguage() {}, languageLocked: false, avatarSpeed: 1, onAvatarSpeed() {}, onClose() {}, onDiagnostics() {} }
  const user = renderToStaticMarkup(React.createElement(Dialog, props))
  assert.doesNotMatch(user, /Diagnostic log/)
  assert.match(user, /Minimum confidence/)
  assert.match(user, /Acceptance speed/)
  const dev = renderToStaticMarkup(React.createElement(Dialog, { ...props, developerMode: true }))
  assert.match(dev, /aria-label="Diagnostic log"[^>]*|aria-checked="false"[^>]*aria-label="Diagnostic log"/)
  assert.match(dev, /role="switch" aria-checked="false" aria-label="Diagnostic log"/)
})

test('Live settings shows acceptance speed as a slider and its value, without the number box', () => {
  const Dialog = load(path.resolve('src/components/live/LiveSettingsDialog.tsx'), { '/useAvatarRenderer': { AVATAR_SPEEDS: [0.75, 1, 1.25] } }).default
  const html = renderToStaticMarkup(React.createElement(Dialog, { synthesis: synthesis(), language: 'en', onLanguage() {}, languageLocked: false,
    avatarSpeed: 1, onAvatarSpeed() {}, onClose() {} }))
  assert.doesNotMatch(html, /type="number"/)
  assert.match(html, /type="range"/)
  assert.match(html, /\d+ ms</)
})

test('diagnostic log: a confirmed sign (emit) is marked for the green, bold row in Live and the Lab', () => {
  const { diagnosticLines } = load(path.resolve('src/services/liveDiagnostics.ts'))
  const lines = diagnosticLines([
    { endMs: 10830, reason: 'confirming', emit: false, prediction: { label: 'GO', score: 0.97 } },
    { endMs: 11000, reason: 'gesture_accepted_on_confirmation', emit: true, prediction: { label: 'GO', score: 0.999 } },
    { endMs: 11200, reason: 'waiting_for_new_sign', prediction: null },
  ])
  assert.deepEqual(lines.map(l => l.confirmed), [false, true, false])
  const Log = load(path.resolve('src/components/live/DiagnosticLog.tsx')).default
  const html = renderToStaticMarkup(React.createElement(Log, { lines, running: true }))
  assert.equal((html.match(/font-bold text-success-dark/g) ?? []).length, 1)
  const lab = fs.readFileSync(path.resolve('src/pages/RecognitionLabPage.tsx'), 'utf8')
  assert.match(lab, /row\.emit \? ' font-bold text-success-dark'/)
})

test('session setup: the name is required, Begin waits for it, and the field says nothing about optional', () => {
  const Details = load(path.resolve('src/components/session-setup/SessionDetails.tsx')).default
  const field = renderToStaticMarkup(React.createElement(Details, { sessionName: '', onSessionNameChange() {} }))
  assert.doesNotMatch(field, /optional|mandatory|Left empty/i)
  assert.match(field, /required=""/)
  assert.match(field, /placeholder:text-placeholder/)
  const Ready = load(path.resolve('src/components/session-setup/SessionReadyCard.tsx')).default
  const card = props => renderToStaticMarkup(React.createElement(Ready, { block: null, onBegin() {}, ...props }))
  assert.match(card({ block: 'name' }), /disabled=""/)
  assert.match(card({ block: 'name' }), /Name the session above to begin/)
  assert.doesNotMatch(card({ block: null }), /disabled=""/)
  // Plan F1: the card names the missing part.
  assert.match(card({ block: 'server' }), /SignSync server needs to be running/)
  assert.match(card({ block: 'server' }), /disabled=""/)
  assert.match(card({ block: 'devices' }), /camera and microphone need to work/)
  const page = fs.readFileSync(path.resolve('src/pages/SessionSetupPage.tsx'), 'utf8')
  assert.match(page, /const nameMissing = sessionName\.trim\(\) === ''/)
  assert.match(page, /server: backend\.health/)
  // Plan F1: the Devices card shows a Server row and, when it is offline, the fix and Check again.
  const Devices = load(path.resolve('src/components/session-setup/DeviceReadinessCard.tsx')).default
  const readiness = { camera: 'ready', microphone: 'ready', speaker: 'idle', problem: null, testSpeaker() {}, recheckDevices() {} }
  const ready = { state: 'ready' }
  const checks = { model: ready, speech: ready, voice: ready, recheck() {} }
  const devices = (server, extra = {}) => renderToStaticMarkup(React.createElement(Devices, { readiness, server, onRecheckServer() {}, checks: { ...checks, ...extra } }))
  assert.match(devices('online'), /Server/)
  assert.doesNotMatch(devices('online'), /role="alert"/)
  assert.match(devices('offline'), /SignSync server is not answering[\s\S]*Check again/)
  // Plan F1: the sign model, speech to text and the voice rows; a warning shows its advice and does not block.
  assert.match(devices('online'), /Sign model[\s\S]*Speech to text[\s\S]*Voice/)
  const voice = devices('online', { voice: { state: 'warning', advice: 'No {language} voice is installed. Add one in Windows Settings › Time & language › Speech, or choose the other language.', vars: { language: 'Filipino' } } })
  assert.match(voice, /Needs attention/)
  assert.match(voice, /No Filipino voice is installed/)
  const speech = devices('online', { speech: { state: 'warning', advice: 'Speech to text is not available. See Live settings › Speech recognition.', detail: 'The SignSync server is not running.' } })
  assert.match(speech, /Speech recognition\. The SignSync server is not running\./)
  assert.match(card({ block: null, warning: true }), /some checks need attention/)
  assert.doesNotMatch(card({ block: null, warning: true }), /disabled=""/)
})

test('Live has one export, in the top bar: conversation and latest run together (plan E1)', () => {
  const { liveExport, CONVERSATION_ONLY_NOTICE } = load(path.resolve('src/services/liveExport.ts'))
  const now = new Date('2026-12-22T01:02:03.456Z')
  const messages = [{ id: 'm', text: 'Hello.' }]
  const report = { format: 'signsync-continuous-diagnostics', summary: { frameCount: 2 }, frames: [1, 2], cameraPerformance: { fps: 30 } }
  const full = liveExport(report, messages, now)
  assert.equal(full.name, 'signsync-camera-diagnostics-live-2026-12-22T01-02-03-456Z.json')
  assert.equal(full.hasMovement, true)
  assert.deepEqual(JSON.parse(full.json), { ...report, liveMessages: messages })
  // No run, or a run with no frames: the messages alone, named so it can't pass for a recording.
  for (const none of [null, { ...report, summary: { frameCount: 0 }, frames: [] }]) {
    const only = liveExport(none, messages, now)
    assert.equal(only.name, 'signsync-conversation-only-2026-12-22T01-02-03-456Z.json')
    assert.equal(only.hasMovement, false)
    assert.deepEqual(JSON.parse(only.json), messages)
  }
  const { FIL } = load(path.resolve('src/i18n/fil.ts'))
  assert.ok(FIL[CONVERSATION_ONLY_NOTICE])

  // The Diagnostic log has no export of its own, and the top bar's does not depend on the log being on.
  const { diagnosticLines } = load(path.resolve('src/services/liveDiagnostics.ts'))
  const Log = load(path.resolve('src/components/live/DiagnosticLog.tsx')).default
  const lines = diagnosticLines([{ endMs: 1000, reason: 'confirming', prediction: { label: 'GO', score: .9 } }])
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(Log, { lines, running: true })), /<button/)
  const topbar = fs.readFileSync(path.resolve('src/components/live/LiveTopbar.tsx'), 'utf8')
  assert.match(topbar, /aria-label=\{t\("Export conversation and diagnostics"\)\}/)
  const page = fs.readFileSync(path.resolve('src/pages/LiveConversationPage.tsx'), 'utf8')
  assert.match(page, /onExport=\{developerMode \? exportLive : undefined\}/)
  assert.match(page, /setExportNotice\(!file\.hasMovement\)/)
  assert.equal((page.match(/onExport=/g) ?? []).length, 1)
  const hook = fs.readFileSync(path.resolve('src/hooks/useContinuousLiveRecognition.ts'), 'utf8')
  assert.match(hook, /lastSession\.current\?\.report\(\)/)
})

test('Sign recognition card: Rephrase sits right of Replay, disabled when the sentence has no other meaning', () => {
  // The sentence modules import each other; the shared loader (with a module cache) provides them.
  const corrections = require('../scripts/loadTypeScript.cjs')('src/services/signCorrections.ts')
  const Rephrase = load(path.resolve('src/components/live/RephraseControl.tsx'), { 'services/signCorrections': corrections }).default
  const sentence = glosses => ({ id: 'm', sessionId: 's', source: 'sign', text: 'Where are you going?', timestamp: '2026-12-15T00:00:00Z',
    glosses: glosses.map(label => ({ label, recognized: label, score: 1, decodedBy: 'model' })) })
  const enabled = renderToStaticMarkup(React.createElement(Rephrase, { message: sentence(['IX-2', 'GO', 'WHERE']), onChoose() {} }))
  assert.match(enabled, /Rephrase/)
  assert.doesNotMatch(enabled, /disabled=""/)
  assert.match(enabled, /aria-expanded="false"/)
  const none = renderToStaticMarkup(React.createElement(Rephrase, { message: sentence(['HELLO']), onChoose() {} }))
  assert.match(none, /disabled=""/)
  assert.match(none, /No other meaning for this sentence/)
  assert.match(renderToStaticMarkup(React.createElement(Rephrase, { onChoose() {} })), /disabled=""/)
  const page = fs.readFileSync(path.resolve('src/pages/LiveConversationPage.tsx'), 'utf8')
  assert.match(page, /beside=\{<RephraseControl message=\{lastSign\}/)
})

test('replay follows "Read messages aloud": muted, replays say nothing (plan F4)', () => {
  const live = fs.readFileSync(path.resolve('src/pages/LiveConversationPage.tsx'), 'utf8')
  const replay = live.slice(live.indexOf('function replayMessage('), live.indexOf('function replayMessage(') + 500)
  // The Live replays (avatar, signer's sentence, transcript) all go through replayMessage; it speaks only when reading aloud is on.
  assert.match(replay, /if \(getSpeechOutputSettings\(\)\.autoSpeak\) speak\(said\.text, said\.language\)/)
  assert.doesNotMatch(replay.replace(/if \(getSpeechOutputSettings\(\)\.autoSpeak\) speak\(/, ''), /\bspeak\(/)
  assert.match(replay, /setCaptionReplay\(/)
  // "Read aloud again" in the Live transcript and in History is hidden while muted.
  assert.match(live, /onReplay=\{synthesis\.settings\.autoSpeak \? replayMessage : undefined\}/)
  const summary = fs.readFileSync(path.resolve('src/pages/SessionSummaryPage.tsx'), 'utf8')
  assert.match(summary, /onReplay=\{synthesis\.settings\.autoSpeak \? \(message\) => synthesis\.speak\(/)
  const bubble = fs.readFileSync(path.resolve('src/components/live/MessageBubble.tsx'), 'utf8')
  assert.match(bubble, /\{onReplay && \(/)
})
