const { test } = require('node:test')
const assert = require('node:assert/strict')
const { hookHarness } = require('./helpers/hookHarness.cjs')
function setup(externalRecognition=false, conversation=require('../scripts/loadTypeScript.cjs')('src/services/liveConversation.ts').createLiveConversationStore(null)) {
  const sockets = []
  const harness = hookHarness('src/hooks/useTranslationStream.ts', 'useTranslationStream', name => {
    if (name.endsWith('/translationSocket')) return { createTranslationSocket: mode => {
      const socket = { mode, connect(fn) { this.emit = fn }, disconnect() {}, sendSign() { return true } }
      sockets.push(socket); return socket
    }}
    if (name.endsWith('/confidence')) return { averageConfidence: () => 99 }
    if (name.endsWith('/sessionStore')) return { useSessionStore: { getState: () => ({ sessionId: 'test' }) } }
    if (name.endsWith('/signCorrections')) return require('../scripts/loadTypeScript.cjs')('src/services/signCorrections.ts')
    if (name.endsWith('/liveConversation')) return { liveConversation: conversation }
    if (name.endsWith('/textToGlosses')) return { avatarRecord: text => ({ avatarGlosses: [`G:${text}`], unsignedWords: [] }) }
    if (name.endsWith('/transcriptDelivery')) return require('../scripts/loadTypeScript.cjs')('src/services/landmarks/transcriptDelivery.ts')
    throw Error(name)
  },()=>[externalRecognition])
  harness.render()
  const ready = () => { sockets.at(-1).emit({ type: 'status', payload: { state: 'ready' } }); return harness.render() }
  const predict = (id, label, accepted, rejectionReason) => {
    assert.equal(harness.render().sendSign({ requestId: id }), true)
    sockets.at(-1).emit({ type: 'prediction', payload: { requestId: id, label, accepted, rejectionReason, score: .967, model: 'candidate' } })
    return harness.render()
  }
  return { harness, ready, predict, sockets, conversation }
}

test('external recognition opens no legacy socket and deduplicates confirmed entries',()=>{
  const {harness,sockets}=setup(true)
  assert.equal(sockets.length,0)
  const entry={requestId:'confirmed',label:'THANK_YOU',score:.967}
  harness.render().appendConfirmedSign(entry)
  harness.render().appendConfirmedSign(entry)
  harness.render().appendConfirmedSign({requestId:'rest',label:'REST',score:.99})
  assert.equal(harness.render().messages.length,1)
  assert.equal(harness.render().messages[0].text,'THANK YOU')
  assert.equal(harness.render().messages[0].confidence,96.7)
  harness.unmount()
})

test('sending a reviewed fingerspelling draft averages the confirmed letter scores', () => {
  const { harness } = setup(true)
  assert.equal(harness.render().submitFingerspelling('  ', [.91]), false)
  assert.equal(harness.render().messages.length, 0)
  assert.equal(harness.render().submitFingerspelling(' EZ ', [.99, .865]), true)
  const { messages } = harness.render()
  assert.equal(messages.length, 1)
  assert.equal(messages[0].source, 'sign')
  assert.equal(messages[0].text, 'EZ')
  assert.equal(messages[0].confidence, 92.8)
  assert.equal(messages[0].confidenceBreakdown.handSignRecognition, 92.8)
  harness.render().submitFingerspelling('Typed draft', [])
  assert.equal(harness.render().messages[1].confidence, undefined)
  harness.unmount()
})
test('candidate auto-transcribes separate accepted signs once, preserving repeats and percentages', () => {
  const { harness, ready, predict, sockets } = setup()
  harness.render().selectMode('p4-candidate'); harness.render(); ready()
  assert.equal(predict('first', 'HELLO', true).messages.length, 1)
  assert.equal(predict('rest', 'REST', false).messages.length, 1)
  assert.equal(predict('idle', 'IDLE_MOVEMENT', false).messages.length, 1)
  assert.equal(predict('blocked', 'WHAT', false, 'insufficient_hand_visibility').messages.length, 1)
  assert.equal(predict('uncertain', 'WHAT', false).messages.length, 1)
  const result = predict('second', 'HELLO', true)
  assert.equal(result.messages.length, 2)
  assert.equal(result.messages[0].text, 'HELLO')
  assert.equal(result.messages[1].text, 'HELLO')
  assert.equal(result.messages[0].confidence, 96.7)
  assert.notEqual(result.messages[0].id, result.messages[1].id)
  sockets.at(-1).emit({ type: 'prediction', payload: { requestId: 'second', label: 'HELLO', accepted: true, score: .967 } })
  assert.equal(harness.render().messages.length, 2)
  harness.unmount()
})
test('v5 stays manual and unsolicited responses cannot append', () => {
  const { harness, ready, predict, sockets } = setup()
  ready()
  assert.equal(predict('manual', 'HELLO', true).messages.length, 0)
  harness.render().addPrediction(); assert.equal(harness.render().messages.length, 1)
  harness.render().addPrediction(); assert.equal(harness.render().messages.length, 1)
  harness.render().selectMode('p4-candidate'); harness.render(); ready()
  sockets.at(-1).emit({ type: 'prediction', payload: { requestId: 'manual', label: 'HELLO', accepted: true, score: .99 } })
  assert.equal(harness.render().messages.length, 1)
  harness.unmount()
})

test('correcting a confirmed sign replaces its text and remembers the model guess', () => {
  const { harness } = setup(true)
  harness.render().appendConfirmedSign({ requestId: 'a', label: 'MOTHER', score: .81 })
  harness.render().correctMessage('a', 'FATHER')
  let [message] = harness.render().messages
  assert.equal(message.text, 'FATHER')
  assert.equal(message.correctedFrom, 'MOTHER')
  assert.equal(message.confidence, 81)
  harness.render().correctMessage('a', 'MOTHER')
  ;[message] = harness.render().messages
  assert.equal(message.text, 'MOTHER')
  assert.equal(message.correctedFrom, undefined)
  harness.unmount()
})

test('spoken messages carry only the measured speech confidence, or none', () => {
  const { harness } = setup(true)
  harness.render().submitSpeech('Where does it hurt?', 87.4)
  harness.render().submitSpeech('No score from this browser', null)
  const [scored, unscored] = harness.render().messages
  assert.equal(scored.confidence, 99) // averageConfidence is stubbed in this harness
  assert.deepEqual({ ...scored.confidenceBreakdown }, { speechRecognition: 87.4 })
  assert.equal(unscored.confidence, undefined)
  assert.equal(unscored.confidenceBreakdown, undefined)
  harness.unmount()
})

test('Live messages live in the conversation store: leaving the page and coming back keeps them', () => {
  const { createLiveConversationStore } = require('../scripts/loadTypeScript.cjs')('src/services/liveConversation.ts')
  const conversation = createLiveConversationStore(null)
  const first = setup(true, conversation)
  first.harness.render().appendSignedUtterance({ sentence: 'How?', signs: [{ requestId: 'u1', label: 'HOW', score: .99, reading: 'HOW', decodedBy: 'model' }] })
  first.harness.render().submitPhrase('Please wait.')
  assert.equal(first.harness.render().messages.length, 2)
  first.harness.unmount() // the owner switched pages
  const back = setup(true, conversation)
  const messages = back.harness.render().messages
  assert.deepEqual([...messages.map(message => message.text)], ['How?', 'Please wait.'])
  // The same utterance arriving again after the re-mount is not added twice.
  back.harness.render().appendSignedUtterance({ sentence: 'How?', signs: [{ requestId: 'u1', label: 'HOW', score: .99, reading: 'HOW', decodedBy: 'model' }] })
  assert.equal(back.harness.render().messages.length, 2)
  back.harness.unmount()
})

test('a signed sentence keeps each sign\'s top 3 and decision time, and a left-out sign keeps its label (plan E2, B1)', () => {
  const { createLiveConversationStore } = require('../scripts/loadTypeScript.cjs')('src/services/liveConversation.ts')
  const { harness } = setup(true, createLiveConversationStore(null))
  harness.render().appendSignedUtterance({ sentence: 'Where are you going?', signs: [
    { requestId: 'g1', label: 'IX-2', score: .977, reading: 'IX-2', decodedBy: 'model', decisionMs: 1604.3, alternatives: [{ label: 'IX-2', score: .977 }, { label: 'IX-3', score: .02 }] },
    { requestId: 'g2', label: 'STUDENT', score: .869, reading: '', decodedBy: 'dropped', decisionMs: 3030 },
    { requestId: 'g3', label: 'GO', score: .999, reading: 'GO', decodedBy: 'model' },
  ] })
  const glosses = JSON.parse(JSON.stringify(harness.render().messages[0].glosses))
  assert.deepEqual(glosses[0], { requestId: 'g1', label: 'IX-2', recognized: 'IX-2', score: .977, decodedBy: 'model', decisionMs: 1604,
    alternatives: [{ label: 'IX-2', score: .977 }, { label: 'IX-3', score: .02 }] })
  assert.equal(glosses[1].label, 'STUDENT')
  assert.equal(glosses[1].decodedBy, 'dropped')
  assert.equal('alternatives' in glosses[2] || 'decisionMs' in glosses[2], false)
  harness.unmount()
})

test('saved replies record the speech engine (spoken only), the avatar signs and the words with no sign (plan F3)', () => {
  const { harness } = setup(true)
  harness.render().submitSpeech('Where does it hurt?', 87.4, false, { kind: 'whisper', model: 'small' })
  harness.render().submitSpeech('Typed reply', null, true, { kind: 'browser-online' })
  harness.render().submitPhrase('Please wait.', 'fil')
  const [spoken, typed, phrase] = harness.render().messages
  assert.deepEqual({ ...spoken.speechEngine }, { kind: 'whisper', model: 'small' })
  assert.deepEqual([...spoken.avatarGlosses], ['G:Where does it hurt?'])
  assert.deepEqual([...spoken.unsignedWords], [])
  assert.equal(typed.speechEngine, undefined, 'a typed reply was never heard by an engine')
  assert.deepEqual([...typed.avatarGlosses], ['G:Typed reply'])
  assert.equal(phrase.speechEngine, undefined)
  assert.deepEqual([...phrase.avatarGlosses], ['G:Please wait.'], 'phrases are signed from the English text')
  harness.unmount()
})
