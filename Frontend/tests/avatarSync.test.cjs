const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')
const { compareJoints, checkClips, clipTiming, runChecks, buildManifest } = require('../scripts/avatarChecks.cjs')

const JOINTS = ['pelvis', 'spine', 'chest', 'hand.L', 'hand.R']
const LABELS = ['AGAIN', 'HELLO', 'IX-1']
const clips = (names = LABELS) => names.map(label => ({ name: `sign_${label}`, duration: 3 }))
const base = overrides => ({
  labels: LABELS, clips: clips(), joints: JOINTS, previousJoints: JOINTS,
  bytes: 1_000_000, maxBytes: 4 * 1048576,
  maxError: { mm: 0.4, joint: 'hand.L', clip: 'sign_AGAIN', time: 1 }, maxErrorLimit: 1,
  mesh: { positionMm: 0, normalDeg: 1, weight: 0, jointMismatches: 0, countMismatch: false },
  ...overrides,
})

test('an unchanged avatar passes every check', () => {
  assert.deepEqual(runChecks(base()), { errors: [], warnings: [] })
})

test('a renamed bone stops the sync and names the bone', () => {
  const renamed = ['pelvis', 'spine', 'chest', 'hand_L', 'hand.R']
  assert.deepEqual(compareJoints(JOINTS, renamed), { removed: ['hand.L'], added: ['hand_L'], reordered: false, same: false })
  const { errors } = runChecks(base({ joints: renamed }))
  assert.equal(errors.length, 1)
  assert.match(errors[0], /Skeleton changed.*removed: hand\.L.*added: hand_L.*--accept-joint-change/)
})

test('a skeleton change goes through only when accepted, as a warning', () => {
  const { errors, warnings } = runChecks(base({ joints: [...JOINTS, 'toe.L'], acceptJointChange: true }))
  assert.deepEqual(errors, [])
  assert.match(warnings[0], /accepted.*added: toe\.L/)
})

test('reordered joints count as a skeleton change', () => {
  const j = compareJoints(JOINTS, ['spine', 'pelvis', 'chest', 'hand.L', 'hand.R'])
  assert.equal(j.reordered, true)
  assert.equal(j.same, false)
})

test('the first sync has no previous skeleton to compare', () => {
  assert.deepEqual(runChecks(base({ previousJoints: null, joints: ['other'] })).errors, [])
})

test('missing, unknown, non-sign and duplicate clips are reported', () => {
  const c = checkClips(LABELS, ['sign_AGAIN', 'sign_AGAIN', 'sign_WAVE', 'Take 001'])
  assert.deepEqual(c.missing, ['HELLO', 'IX-1'])
  assert.deepEqual(c.unknown, ['WAVE'])
  assert.deepEqual(c.notSign, ['Take 001'])
  assert.deepEqual(c.duplicates, ['sign_AGAIN'])
  assert.equal(runChecks(base({ clips: [{ name: 'sign_AGAIN', duration: 3 }] })).errors.length, 1)
})

test('zero-length clips, oversize files and lossy compression fail', () => {
  assert.match(runChecks(base({ clips: [...clips(['AGAIN', 'HELLO']), { name: 'sign_IX-1', duration: 0 }] })).errors[0], /sign_IX-1 has no length/)
  assert.match(runChecks(base({ bytes: 5 * 1048576 })).errors[0], /over the 4\.00 MB budget/)
  assert.match(runChecks(base({ maxError: { mm: 3, joint: 'hand.L', clip: 'sign_HELLO', time: 2 } })).errors[0], /moved hand\.L by 3\.00 mm in sign_HELLO/)
  assert.match(runChecks(base({ mesh: { positionMm: 0, normalDeg: 5, weight: 0, jointMismatches: 0, countMismatch: false } })).errors[0], /normalDeg/)
  assert.match(runChecks(base({ mesh: { positionMm: 0, normalDeg: 0, weight: 0, jointMismatches: 7, countMismatch: false } })).errors[0], /bone binding of 7 vertices/)
})

test('lead-in/out frames become seconds, clamped to the clip', () => {
  const sidecar = { fps: 30, clips: { sign_AGAIN: { lead: [24, 30] }, sign_HELLO: { lead: [90, 90] } } }
  assert.deepEqual(clipTiming('sign_AGAIN', 4, sidecar, 30), { leadIn: 0.8, leadOut: 1 })
  assert.deepEqual(clipTiming('sign_HELLO', 2, sidecar, 30), { leadIn: 2, leadOut: 0 })
  assert.deepEqual(clipTiming('sign_IX-1', 3, sidecar, 30), { leadIn: null, leadOut: null })
  assert.deepEqual(clipTiming('sign_AGAIN', 4, null, 30), { leadIn: null, leadOut: null })
})

test('the manifest lists clips by label with their lengths', () => {
  const m = buildManifest({ file: 'signsync_avatar.abcd1234.glb', hash: 'abcd1234', bytes: 10, sourceBytes: 20, joints: JOINTS, clips: clips(), sidecar: null, fps: 30, exportedAt: 'x', maxError: null, mesh: null })
  assert.deepEqual(Object.keys(m.clips), ['AGAIN', 'HELLO', 'IX-1'])
  assert.deepEqual(m.clips.AGAIN, { clip: 'sign_AGAIN', duration: 3, leadIn: null, leadOut: null })
  assert.equal(m.leads, false)
})

test('the synced avatar in public/ matches the sign catalog', () => {
  const dir = 'public/models/avatar'
  const manifestFile = path.join(dir, 'avatar-manifest.json')
  if (!fs.existsSync(manifestFile)) return
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
  const { AVATAR_CLIP_LABELS } = load('src/services/signs/signCatalog.ts')
  // 114 signs + A-Z letter clips.
  assert.equal(AVATAR_CLIP_LABELS.length, 140)
  assert.deepEqual(Object.keys(manifest.clips).sort(), [...AVATAR_CLIP_LABELS].sort())
  assert.equal(manifest.leads, true, 'the Blender sidecar was synced (lead-in/out for chaining)')
  assert.ok(fs.existsSync(path.join(dir, manifest.file)), `${manifest.file} is missing`)
  assert.equal(fs.readdirSync(dir).filter(f => f.endsWith('.glb')).length, 1, 'exactly one avatar GLB is served')
  for (const clip of Object.values(manifest.clips)) assert.ok(clip.duration > 0)
})
