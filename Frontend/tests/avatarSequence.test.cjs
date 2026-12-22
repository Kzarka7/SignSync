const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const load = require('../scripts/loadTypeScript.cjs')

const seq = load('src/services/avatar/avatarSequence.ts')
const { planSequence, SequenceRunner, BLEND, ENTRY_FADE, REST_FADE, LOOP_PAUSE } = seq

const clips = {
  HELLO: { duration: 3, leadIn: 0.6, leadOut: 0.7 },
  THANK_YOU: { duration: 4, leadIn: 0.8, leadOut: 0.5 },
  WHERE: { duration: 2.5, leadIn: 0.5, leadOut: 0.6 },
  SHORT: { duration: 1.2, leadIn: 0.5, leadOut: 0.5 },
  NOLEADS: { duration: 2, leadIn: null, leadOut: null },
}
const eq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b)
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)

test('resting chest lift cycles smoothly from neutral to four millimetres and back', () => {
  for (const offset of [0, 4000, 8000]) {
    close(seq.restingChestLift(offset), 0)
    close(seq.restingChestLift(offset + 1000), .002)
    close(seq.restingChestLift(offset + 2000), .004)
    close(seq.restingChestLift(offset + 3000), .002)
  }
})

test('while recognition runs the resting avatar finishes its breath, then stops drawing (plan C9)', () => {
  const breath = new seq.RestingBreath()
  close(breath.step(1000), 0)
  assert.equal(breath.step(1040), null)            // between the 12 fps frames
  close(breath.step(3000), .004)                   // top of the breath
  breath.still = true
  assert.equal(breath.wanted, true)                // no jump from the raised chest
  close(breath.step(4000), .002)
  assert.equal(breath.step(5001), 0)               // ends in the rest pose
  assert.equal(breath.wanted, false)
  breath.still = false                             // recognition stopped: breathing comes back from rest
  assert.equal(breath.wanted, true)
  close(breath.step(9000), 0)
})

test('an avatar resting for the first time during recognition never starts to breathe', () => {
  const breath = new seq.RestingBreath()
  breath.still = true
  assert.equal(breath.wanted, false)
  breath.still = false
  breath.step(0)
  breath.still = true
  breath.reset()                                   // a reply plays: afterwards it rests without breathing
  assert.equal(breath.wanted, false)
})

test('middle signs skip their lead-in and lead-out; the ends keep them', () => {
  const { segments, missing } = planSequence(['HELLO', 'THANK_YOU', 'WHERE'], clips)
  eq(missing, [])
  eq(segments.map(s => [s.label, s.from, s.to]), [
    ['HELLO', 0, 3 - 0.7],
    ['THANK_YOU', 0.8, 4 - 0.5],
    ['WHERE', 0.5, 2.5],
  ])
  assert.equal(segments[0].fade, ENTRY_FADE)
  assert.equal(segments[1].fade, BLEND)
})

test('a single sign plays whole', () => {
  const { segments } = planSequence(['HELLO'], clips)
  eq(segments.map(s => [s.from, s.to]), [[0, 3]])
})

test('without lead data (no Blender sidecar) every sign plays whole', () => {
  const { segments } = planSequence(['NOLEADS', 'NOLEADS', 'NOLEADS'], clips)
  eq(segments.map(s => [s.from, s.to]), [[0, 2], [0, 2], [0, 2]])
})

test('trimming that would leave almost nothing keeps the whole clip', () => {
  const { segments } = planSequence(['HELLO', 'SHORT', 'WHERE'], clips)
  eq([segments[1].from, segments[1].to], [0, 1.2])
})

test('labels with no clip are skipped but keep their caption index', () => {
  const { segments, missing } = planSequence(['HELLO', 'NOPE', 'WHERE'], clips)
  eq(missing, ['NOPE'])
  eq(segments.map(s => s.index), [0, 2])
})

test('the runner hands over each sign one blend before it ends, then rests', () => {
  const { segments } = planSequence(['HELLO', 'THANK_YOU', 'WHERE'], clips)
  const runner = new SequenceRunner(segments)
  const first = runner.start()
  eq(first.events, [{ type: 'signStart', index: 0 }])
  assert.equal(first.commands[0].type, 'play')

  const hello = segments[0].to - segments[0].from
  // Just before the handoff: nothing.
  eq(runner.update(hello - BLEND - 0.01), { commands: [], events: [] })
  // Crossing it: THANK_YOU starts.
  const step = runner.update(0.02)
  eq(step.events, [{ type: 'signStart', index: 1 }])
  assert.equal(step.commands[0].segment.label, 'THANK_YOU')

  // A big step can cross several handoffs at once and still report each sign.
  const rest = runner.update(100)
  eq(rest.events, [{ type: 'signStart', index: 2 }, { type: 'finished' }])
  eq(rest.commands.map(c => c.type), ['play', 'rest'])
  assert.equal(rest.commands[1].fade, REST_FADE)
  assert.equal(runner.done, true)
  eq(runner.update(1), { commands: [], events: [] })
})

test('the total time follows the clips (speed is applied by the caller as scaled dt)', () => {
  const { segments } = planSequence(['HELLO', 'WHERE'], clips)
  const runner = new SequenceRunner(segments)
  runner.start()
  let elapsed = 0
  const dt = 1 / 60
  while (!runner.done && elapsed < 60) { runner.update(dt); elapsed += dt }
  const expected = (segments[0].to - segments[0].from) - segments[1].fade + (segments[1].to - segments[1].from)
  assert.ok(Math.abs(elapsed - expected) <= dt + 1e-9, `${elapsed} vs ${expected}`)
})

test('loop mode rests, pauses, and starts again without finishing', () => {
  const { segments } = planSequence(['HELLO'], clips)
  const runner = new SequenceRunner(segments, true)
  runner.start()
  const end = runner.update(3)
  eq(end.commands.map(c => c.type), ['rest'])
  eq(end.events, [])
  eq(runner.update(LOOP_PAUSE - 0.01), { commands: [], events: [] })
  const again = runner.update(0.02)
  eq(again.events, [{ type: 'signStart', index: 0 }])
  assert.equal(runner.done, false)
})

test('an empty sequence finishes at once', () => {
  const runner = new SequenceRunner([])
  eq(runner.start().events, [{ type: 'finished' }])
  assert.equal(runner.done, true)
})

test('fades never exceed half of either neighbouring segment', () => {
  const { segments } = planSequence(['SHORT', 'SHORT', 'SHORT'], clips)
  for (const s of segments) assert.ok(s.fade <= (s.to - s.from) / 2 + 1e-9)
  close(segments[1].fade, Math.min(BLEND, 0.6))
})

test('the synced manifest gives every catalog sign and letter a playable clip', () => {
  const file = 'public/models/avatar/avatar-manifest.json'
  if (!fs.existsSync(file)) return
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
  const { AVATAR_CLIP_LABELS } = load('src/services/signs/signCatalog.ts')
  const timing = Object.fromEntries(Object.entries(manifest.clips).map(([k, c]) => [k, c]))
  const { segments, missing } = planSequence([...AVATAR_CLIP_LABELS], timing)
  eq(missing, [])
  assert.equal(segments.length, AVATAR_CLIP_LABELS.length)
  for (const s of segments) assert.ok(s.to - s.from >= 0.4, s.label)
})
