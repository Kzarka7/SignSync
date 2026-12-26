const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const load = require('../scripts/loadTypeScript.cjs')

const seq = load('src/services/avatar/avatarSequence.ts')
const { planSequence, SequenceRunner, PoseMix, BLEND, LONG_BLEND, LETTER_DIP, ENTRY_FADE, REST_FADE, LOOP_PAUSE } = seq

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

// ---- changes between signs: longer for a long way, a dip between equal letters

const letters = { E: { duration: 2.8, leadIn: 0.93, leadOut: 0.93 }, L: { duration: 2.8, leadIn: 0.93, leadOut: 0.93 }, A: { duration: 2.8, leadIn: 0.93, leadOut: 0.93 } }
const wayOf = metres => () => metres
const playedFor = (segments) => {
  const runner = new SequenceRunner(segments)
  runner.start()
  let t = 0
  while (!runner.done && t < 60) { runner.update(1 / 1000); t += 1 / 1000 }
  return t
}

test('a change takes longer the further the hands have to go: 0.2 s when close, at most 0.4 s', () => {
  const fade = metres => planSequence(['HELLO', 'WHERE'], clips, wayOf(metres)).segments[1].fade
  for (const [metres, seconds] of [[0, .2], [.1, .2], [.15, .2], [.275, .3], [.4, .4], [.71, .4], [5, .4]]) close(fade(metres), seconds)
  assert.equal(BLEND, 0.2)
  assert.equal(LONG_BLEND, 0.4)
})

test('a short change is the plain crossfade it always was: both signs keep moving, nothing waits', () => {
  const [, next] = planSequence(['HELLO', 'WHERE'], clips, wayOf(.12)).segments
  eq([next.fade, next.tail, next.wait, next.eased, next.dip], [BLEND, BLEND, 0, false, 0])
})

test('the way is measured from the last pose of one sign to the first pose of the next', () => {
  const asked = []
  planSequence(['HELLO', 'NOPE', 'THANK_YOU', 'WHERE'], clips, (from, to) => { asked.push([from, to]); return 0 })
  eq(asked, [
    [{ label: 'HELLO', time: 3 - 0.7 }, { label: 'THANK_YOU', time: 0.8 }],
    [{ label: 'THANK_YOU', time: 4 - 0.5 }, { label: 'WHERE', time: 0.5 }],
  ])
})

test('in a long change the signs wait for each other: only 0.1 s of each overlaps, the sentence gets longer by the rest', () => {
  const near = planSequence(['HELLO', 'THANK_YOU', 'WHERE'], clips, wayOf(0)).segments
  const far = planSequence(['HELLO', 'THANK_YOU', 'WHERE'], clips, wayOf(.7)).segments
  for (const s of far.slice(1)) {
    close(s.tail, .1)               // the sign before still plays 0.1 s of its end ...
    close(s.fade - s.wait, .1)      // ... and this one the first 0.1 s of its start
    assert.equal(s.eased, true)
  }
  assert.equal(JSON.stringify(far.map(s => [s.from, s.to])), JSON.stringify(near.map(s => [s.from, s.to])))  // the signs themselves are not touched
  assert.ok(Math.abs(playedFor(far) - playedFor(near) - 2 * (LONG_BLEND - BLEND) - 2 * 0.2) < .01)
})

test('a long change starts 0.1 s before the sign ends and the next sign starts after its wait', () => {
  const { segments } = planSequence(['HELLO', 'WHERE'], clips, wayOf(.7))
  const runner = new SequenceRunner(segments)
  runner.start()
  const hello = segments[0].to - segments[0].from
  eq(runner.update(hello - .11).events, [])
  eq(runner.update(.02).events, [{ type: 'signStart', index: 1 }])
  const where = segments[1].to - segments[1].from
  assert.equal(runner.update(segments[1].wait + where - .02).events.length, 0)
  eq(runner.update(.02).events, [{ type: 'finished' }])
})

test('two equal letters get a dip between them and take no more time than before', () => {
  const { segments } = planSequence(['E', 'L', 'L', 'A'], letters, wayOf(0))
  eq(segments.map(s => s.dip), [0, 0, LETTER_DIP, 0])
  close(segments[2].fade, .4)
  close(segments[2].wait, .1)
  const plain = planSequence(['E', 'L', 'E', 'A'], letters, wayOf(0)).segments
  assert.ok(Math.abs(playedFor(segments) - playedFor(plain)) < .01)
})

test('two equal numbers get the same dip as two equal letters ("Room 55"), different numbers do not', () => {
  const names = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN']
  const numbers = Object.fromEntries(['ROOM', ...names].map(name => [name, letters.L]))
  eq(planSequence(['ROOM', 'FIVE', 'FIVE'], numbers, wayOf(0)).segments.map(s => s.dip), [0, 0, LETTER_DIP])
  for (const name of names) eq(planSequence([name, name], numbers, wayOf(0)).segments.map(s => s.dip), [0, LETTER_DIP], name)
  eq(planSequence(['FIVE', 'SIX', 'FIVE'], numbers, wayOf(0)).segments.map(s => s.dip), [0, 0, 0])
  eq(planSequence(['ROOM', 'ROOM'], numbers, wayOf(0)).segments.map(s => s.dip), [0, 0])  // a word signed twice moves by itself
  const plain = planSequence(['FIVE', 'SIX'], numbers, wayOf(0)).segments
  assert.ok(Math.abs(playedFor(planSequence(['FIVE', 'FIVE'], numbers, wayOf(0)).segments) - playedFor(plain)) < .01)
})

test('only still letters dip: not J or Z, which move back by themselves, and not a repeated sign', () => {
  eq(planSequence(['L', 'L'], letters, wayOf(.18)).segments.map(s => s.dip), [0, 0])
  eq(planSequence(['HELLO', 'HELLO'], clips, wayOf(0)).segments.map(s => s.dip), [0, 0])
})

test('a change never takes more than half of a short sign', () => {
  const { segments } = planSequence(['HELLO', 'SHORT', 'WHERE'], { ...clips, SHORT: { duration: 1.3, leadIn: .45, leadOut: .45 } }, wayOf(.7))
  const short = segments[1].to - segments[1].from
  assert.ok(segments[1].fade - segments[1].wait <= short / 2 + 1e-9 && segments[2].tail <= short / 2 + 1e-9)
})

// ---- the shares of the clips in the drawn pose

const total = shares => [...shares.values()].reduce((sum, x) => sum + x, 0)

test('a crossfade is linear, always adds up to 1 and ends with only the new clip', () => {
  const mix = new PoseMix('idle')
  mix.start('A', .2)
  assert.equal(mix.shows('A'), true)
  assert.equal(mix.changing, true)
  for (const share of [.25, .5, .75]) {
    const now = mix.update(.05)
    close(now.get('A'), share)
    close(total(now), 1)
  }
  eq([...mix.update(.06)], [['A', 1]])
  assert.equal(mix.changing, false)
  assert.equal(mix.target, 'A')
})

test('a long change starts and stops softly', () => {
  const mix = new PoseMix('idle')
  mix.start('A', .4, { eased: true })
  const steps = Array.from({ length: 10 }, () => mix.update(.04).get('A'))
  assert.ok(steps[0] < .04 && steps[8] > .96 && steps[9] === 1)
  close(steps[4], .5)
})

test('a new sign in the middle of a change takes over from what shows, without a jump', () => {
  const mix = new PoseMix('idle')
  mix.start('A', .2)
  const before = new Map(mix.update(.05))          // idle 0.75, A 0.25
  mix.start('B', .2)
  const after = mix.update(1e-6)
  for (const clip of ['idle', 'A']) assert.ok(Math.abs(after.get(clip) - before.get(clip)) < 1e-4)
  assert.ok(after.get('B') < 1e-4)
  close(total(mix.update(.1)), 1)
  eq([...mix.update(.2)], [['B', 1]])
})

test('back to a clip that still shows: its share only grows', () => {
  const mix = new PoseMix('idle')
  mix.start('A', .2)
  mix.update(.1)
  mix.start('idle', .3)
  let last = 0
  for (let i = 0; i < 6; i++) { const share = mix.update(.05).get('idle'); assert.ok(share >= last - 1e-12); last = share }
  eq([...mix.update(.05)], [['idle', 1]])
})

test('the dip between equal letters takes up to 9 % of the resting pose and is gone at the end', () => {
  const mix = new PoseMix('idle')
  mix.start('L', .001)
  mix.update(1)
  mix.start('L2', .4, { eased: true, dip: LETTER_DIP })
  const rest = Array.from({ length: 8 }, () => { const now = mix.update(.05); close(total(now), 1); return now.get('idle') ?? 0 })
  close(rest[3], LETTER_DIP)                       // the middle
  assert.ok(rest[0] > 0 && rest[0] < .02 && rest[6] < .02 && rest[7] < 1e-9)
  assert.equal(Math.max(...rest), rest[3])
  eq([...mix.update(.001)], [['L2', 1]])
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
