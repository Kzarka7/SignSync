const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')
const { createDiagnosticSession } = load(path.resolve('src/services/landmarks/recognitionDiagnostics.ts'))
const { endShapeDistance, fingerspellingBlock, FINGERSPELLING_SETTINGS } = load(path.resolve('src/services/landmarks/fingerspelling.ts'))

// A still left hand; `spread` changes the handshape (finger joints move relative to the wrist).
function frame(t, spread = 0) {
  const features = Array(164).fill(0)
  features[7] = features[11] = 1; features[36] = 1
  for (let j = 0; j < 21; j++) {
    const o = 37 + j * 3
    features[o] = .4 + (j % 5) * .02 * (1 + spread); features[o + 1] = .6 - Math.floor(j / 4) * .03; features[o + 2] = 0
  }
  return { timestamp: t, valid: true, features }
}
const reply = (label, score = .99) => ({ requestId: 'r', label, accepted: true, score,
  top3: [{ label, score }, { label: 'OTHER', score: 1 - score }], model: 'test', inferenceMs: 1, frameCount: 40 })

async function spell(labelAt, shapeAt = () => 0, fingerspelling = true) {
  let n = 0
  const session = createDiagnosticSession({ source: 'video', name: 'fs', onChange() {}, now: () => 0, id: () => `r${++n}`,
    recognitionMode: 'segmented', segmentAcceptance: 'confirmation', minimumConfidence: .9, waitForConfirmation: true,
    motionProfile: 'motion-e', fingerspelling, settings: { strideMs: 150 },
    predict: async request => reply(labelAt(request.frames[request.frames.length - 1].timestamp)) })
  for (let t = 0; t <= 6000; t += 33) await session.observeFeatures(frame(t, shapeAt(t)))
  await session.finish()
  return session.report()
}

test('a new letter is accepted in place without moving the hand', async () => {
  const report = await spell(t => t < 3000 ? 'A' : 'B', t => t < 3000 ? 0 : .5)
  assert.equal(report.transcript.map(e => e.label).join(''), 'AB')
  assert.ok(!report.segmentationEvents.some(e => e.type === 'complete'), 'a held letter does not end the segment')
})

test('a held letter is accepted once', async () => {
  const report = await spell(() => 'A')
  assert.equal(report.transcript.map(e => e.label).join(''), 'A')
})

test('J or Z is blocked unless the window ends in its end handshape', async () => {
  const frames = Array.from({ length: 30 }, (_, i) => frame(i * 33))
  assert.ok(endShapeDistance(frames, 'J') > FINGERSPELLING_SETTINGS.motionLetterEndMax)
  assert.equal(fingerspellingBlock(frames, 'J'), 'motion_letter_end_shape_mismatch')
  assert.equal(fingerspellingBlock(frames, 'A'), null)
  const report = await spell(t => t < 3000 ? 'A' : 'Z', t => t < 3000 ? 0 : .5)
  assert.equal(report.transcript.map(e => e.label).join(''), 'A')
  assert.ok(report.rows.some(r => r.reason === 'motion_letter_end_shape_mismatch'))
})
