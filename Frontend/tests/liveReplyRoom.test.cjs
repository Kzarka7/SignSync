// Plan F2, E3 and E7 together: the real reply path (mic hook, engines, voice level, read-aloud, echo guard, reply box)
// in a simulated room. What this cannot show: real microphones, speakers, browsers' own timing and echo cancellation.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { liveRoom } = require('./helpers/liveRoom.cjs')

// ---------- F2: the microphone's failures ----------

test('F2: a blocked mic says so, keeps the words, and comes back by itself when allowed', async () => {
  for (const engine of ['auto', 'whisper']) {
    const room = liveRoom({ engine, autoSendMs: 0 })
    await room.pressMic()
    await room.wait(500)
    room.say('please wait here'); await room.wait(4000)
    assert.equal(room.speech.transcript, 'please wait here', engine)
    // Blocked in the address bar mid-reply: the browser ends the microphone's track, or stops its own engine.
    room.micAllowed = false
    for (const track of room.tracks) track.end()
    if (engine === 'auto') room.recognizers.at(-1).fail('not-allowed')
    await room.wait(6500)
    assert.match(room.banner ?? '', /browser blocked it.*tries again by itself/, engine)
    assert.equal(room.textBox()?.props.value, 'please wait here', engine)
    room.micAllowed = true
    await room.wait(10000)
    assert.equal(room.banner, null, engine)
    room.say('for the nurse'); await room.wait(4000)
    assert.equal(room.speech.transcript, 'please wait here for the nurse', engine)
    room.close()
  }
})

test('F2: no microphone plugged in is not called "blocked"', async () => {
  const room = liveRoom({ engine: 'whisper' })
  room.micMissing = true
  await room.pressMic(); await room.wait(500)
  assert.match(room.banner, /no microphone was found/)
  room.close()
})

test('F2: Whisper missing: the banner says so, and typing a reply is never interrupted by the retries', async () => {
  const room = liveRoom({ engine: 'whisper', whisper: { available: false, reason: 'faster-whisper is not installed on the SignSync server.' } })
  await room.pressMic(); await room.wait(500)
  assert.match(room.banner, /offline speech \(Whisper\) isn't available/)
  room.focusLosses = 0
  await room.wait(12000)
  assert.equal(room.focusLosses, 0, 'the text box stays while the mic retries')
  await room.type('Please sit')
  await room.wait(12000)
  assert.equal(room.textBox()?.props.value, 'Please sit')
  await room.type('Please sit down')
  room.whisper = { available: true }
  await room.wait(12000)
  assert.equal(room.textBox()?.props.value, 'Please sit down', 'a mic that comes back does not take the box from someone typing')
  await room.pressSend()
  assert.deepEqual(room.sent.map(s => [s.text, s.typed]), [['Please sit down', true]])
  room.close()
})

test('F2: a typed fix to the heard words survives the retries', async () => {
  const room = liveRoom({ autoSendMs: 0, whisper: { available: false, reason: 'faster-whisper is not installed.' } })
  await room.pressMic(); await room.wait(200)
  room.say('please weight here'); await room.wait(3000)
  room.online = false; room.recognizers.at(-1).fail('network'); await room.wait(500)
  assert.equal(room.textBox().props.value, 'please weight here')
  await room.type('please wait here')
  await room.wait(12000)
  assert.equal(room.textBox()?.props.value, 'please wait here')
  room.close()
})

test('F2: the backend stops while Whisper listens: words stay, nothing half-said is sent, and it recovers', async () => {
  const room = liveRoom({ engine: 'whisper' })
  await room.pressMic(); await room.wait(500)
  room.say('please wait'); await room.wait(1200)
  room.say('here'); room.serverUp = false
  await room.wait(9000)
  assert.match(room.banner, /SignSync server isn't responding/)
  assert.deepEqual(room.sent, [], 'an outage is not the end of a reply')
  room.serverUp = true
  await room.wait(5500)
  const from = room.now
  room.say('for the doctor'); await room.wait(9000)
  assert.equal(room.sent.length, 1)
  assert.match(room.sent[0].text, /^please wait .*for the doctor$/)
  assert.ok(room.sent[0].at > from)
  assert.equal(room.banner, null)
  room.close()
})

test('F2: offline with the browser engine: no installed fallback, then back online, no early send', async () => {
  const room = liveRoom({ whisper: { available: false, reason: 'faster-whisper is not installed on the SignSync server.' } })
  await room.pressMic(); await room.wait(200)
  room.say('good morning'); await room.wait(1500)
  room.online = false; room.recognizers.at(-1).fail('network')
  await room.wait(8000)
  assert.match(room.banner, /tries again by itself/)
  assert.deepEqual(room.sent, [])
  room.online = true
  while (!room.speech.isListening) await room.wait(100)
  await room.wait(500)
  assert.deepEqual(room.sent, [], 'the words from before the outage are not sent the moment the mic is back')
  room.say('how are you'); await room.wait(6000)
  assert.deepEqual(room.sent.map(s => s.text), ['good morning how are you'])
  room.close()
})

test('F2: offline with Whisper as the fallback: the words heard online stay in front', async () => {
  const room = liveRoom()
  await room.pressMic(); await room.wait(200)
  room.say('good morning'); await room.wait(1200)
  room.online = false; room.recognizers.at(-1).fail('network'); await room.wait(300)
  room.say('how are you'); await room.wait(3400)
  assert.equal(room.speech.transcript, 'good morning how are you')
  await room.wait(5000)
  assert.deepEqual(room.sent.map(s => s.text), ['good morning how are you'])
  room.close()
})

test('F2: a microphone taken by another tab ("aborted") really stops', async () => {
  const room = liveRoom({ autoSendMs: 0 })
  await room.pressMic(); await room.wait(200)
  room.recognizers[0].fail('aborted'); await room.wait(1000)
  assert.equal(room.speech.isListening, false)
  assert.equal(room.recognizers[0].on, false, 'no recognizer keeps running behind a mic that shows as off')
  room.close()
})

test('F2: turning the mic off while it is proving itself clears its notice', async () => {
  const room = liveRoom({ autoSendMs: 0, whisper: { available: false, reason: 'faster-whisper is not installed.' } })
  await room.pressMic(); await room.wait(200)
  room.online = false; room.recognizers.at(-1).fail('network'); await room.wait(500)
  room.online = true
  while (!room.speech.isListening) await room.wait(100)
  assert.ok(room.banner)
  await room.pressMic(); await room.wait(500)
  assert.equal(room.banner, null)
  assert.equal(room.speech.isListening, false)
  room.close()
})

test('F2: a blocked mic trying again is not a new staff turn, so it never cuts the signer\'s sentence', async () => {
  const room = liveRoom({ engine: 'whisper' })
  room.micAllowed = false
  const seen = []
  await room.pressMic()
  for (let i = 0; i < 160; i++) { await room.wait(100); seen.push(room.speech.micOn) }
  assert.ok(room.tracks.length === 0 && seen.every(on => on), 'the Live page ends the signer\'s turn when micOn turns on')
  await room.pressMic(); await room.wait(100)
  assert.equal(room.speech.micOn, false)
  room.close()
})

// ---------- E3: auto-send ----------

const fan = t => -46 + 1.5 * Math.sin(t / 170)
const REPLIES = [
  ['normal', { }], ['normal, short', { text: 'yes' }], ['normal, fast', { wordMs: 220, gapMs: 60 }], ['normal, quiet voice', { db: -42 }],
  ['slow', { wordMs: 700, gapMs: 600 }], ['slow, long words', { wordMs: 1100, gapMs: 300 }], ['slow, wide gaps', { gapMs: 1200 }],
  ['slow, engine 1.5 s behind', { gapMs: 900, lagMs: 1500 }],
  ['pause 1.5 s', { pauses: { 2: 1500 } }], ['pause 2.0 s', { pauses: { 2: 2000 } }], ['pause 2.3 s', { pauses: { 2: 2300 } }],
  ['two pauses of 2.2 s', { pauses: { 1: 2200, 4: 2200 } }], ['pause 2.3 s, engine 1.2 s behind', { pauses: { 3: 2300 }, lagMs: 1200 }],
  ['pause, then a long word', { pauses: { 2: 2300 }, wordMs: 1200 }],
  ['fan', { noise: fan }], ['fan, slow', { noise: fan, wordMs: 700, gapMs: 700 }], ['fan, pause 2.3 s', { noise: fan, pauses: { 2: 2300 } }],
  ['fan, quiet voice', { noise: fan, db: -33 }], ['fan switched on mid-reply', { noise: t => t > 2500 ? fan(t) : -62 }],
  ['door slams mid-pause', { noise: t => t > 2300 && t < 2400 ? -20 : -58, pauses: { 2: 2200 } }],
]

for (const engine of ['auto', 'whisper']) test(`E3: 20 replies at 2.5 s, ${engine}: none cut mid-sentence, each sent after the speaker stops`, async () => {
  assert.equal(REPLIES.length, 20)
  const wrong = []
  for (const [name, { text = 'please wait here for the nurse', noise, lagMs = 300, ...speech }] of REPLIES) {
    const room = liveRoom({ engine, noise, lagMs })
    await room.pressMic()
    const stopped = room.say(text, { at: 1000, ...speech })
    await room.until(stopped + 9000)
    const waited = room.sent.length ? room.sent[0].at - stopped : null
    // The countdown starts at the last voice or the last new words, whichever is later; Whisper's words come every 1.5 s.
    // A fan that starts mid-reply counts as voice until the level has been steady for 3 s: the send is held, never early.
    const latest = 2500 + (engine === 'whisper' ? 2000 : lagMs) + 500 + (name === 'fan switched on mid-reply' ? 3000 : 0)
    if (room.sent.length !== 1 || room.sent[0].text !== text || waited < 2400 || waited > latest) wrong.push([name, waited, room.sent.map(s => s.text)])
    room.close()
  }
  assert.deepEqual(wrong, [])
})

// ---------- E7: SignSync's own voice ----------

for (const engine of ['auto', 'whisper']) {
  test(`E7: SignSync reads a sentence aloud with the mic on, ${engine}: no reply is created`, async () => {
    for (const finalMs of [500, 900, 1500]) {
      const room = liveRoom({ engine, finalMs })
      await room.pressMic(); await room.wait(1000)
      await room.speakAloud('I am sick today'); await room.wait(12000)
      await room.speakAloud('Where is the nurse'); await room.speakAloud('Thank you'); await room.wait(12000)
      assert.deepEqual(room.sent, [], `final ${finalMs} ms late`)
      assert.equal(room.speech.transcript, '')
      room.say('please sit down'); await room.wait(8000)
      assert.deepEqual(room.sent.map(s => s.text), ['please sit down'], 'the mic still works afterwards')
      room.close()
    }
  })

  test(`E7: the mic turned on while SignSync is speaking, ${engine}: no reply is created`, async () => {
    const room = liveRoom({ engine })
    await room.speakAloud('I am sick today and my head hurts'); await room.wait(700)
    await room.pressMic(); await room.wait(12000)
    assert.deepEqual(room.sent, [])
    room.close()
  })

  test(`E7: SignSync speaks in the middle of a spoken reply, ${engine}: the person's words stay, its own do not`, async () => {
    // From 0.5 s: a word said just before SignSync starts, that the browser has not shown yet, cannot be told from an echo.
    for (const cut of [500, 700, 1500]) {
      const room = liveRoom({ engine })
      await room.pressMic(); await room.wait(1000)
      const end = room.say('please wait')
      await room.until(end + cut)
      await room.speakAloud('I am sick'); await room.wait(2600)
      assert.deepEqual(room.sent, [], 'nothing is sent while SignSync speaks')
      room.say('for the nurse'); await room.wait(8000)
      assert.deepEqual(room.sent.map(s => s.text), ['please wait for the nurse'], `spoke ${cut} ms after the person`)
      room.close()
    }
  })

  test(`E7: the mic comes back from a failure while SignSync speaks, ${engine}: still no reply`, async () => {
    const room = liveRoom({ engine, whisper: { available: true } })
    room.micAllowed = false
    await room.pressMic(); await room.wait(4500)
    await room.speakAloud('I am sick today and I need to see the nurse now please'); room.micAllowed = true
    await room.wait(20000)
    assert.deepEqual(room.sent, [])
    assert.equal(room.speech.transcript, '')
    room.close()
  })
}
