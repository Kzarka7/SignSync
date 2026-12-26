const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const load = require('../scripts/loadTypeScript.cjs')

const { distanceFor, restingRoom, easeStep } = load('src/services/avatar/avatarFraming.ts')

const TAN = Math.tan(13 * Math.PI / 180)  // the viewer's 26 degree lens
// Where a point lands in the picture: across and up go from -1 to 1 between the edges. The camera is level, its lower edge on the waist line.
const project = ({ side, up, ahead }, distance, aspect) => ({
  across: side / ((distance - ahead) * TAN * aspect),
  up: (up - distance * TAN) / ((distance - ahead) * TAN),
})

test('the camera stands as close as the outermost point allows, and every point is in the picture', () => {
  const points = [{ side: .63, up: .4, ahead: .29 }, { side: -.5, up: .1, ahead: .37 }, { side: .2, up: .85, ahead: .31 }, { side: 0, up: .77, ahead: 0 }]
  for (const aspect of [.8, 1.19, 1.47, 2.4]) {
    const distance = distanceFor(points, TAN, aspect)
    const seen = points.map(p => project(p, distance, aspect))
    for (const p of seen) assert.ok(Math.abs(p.across) < 1 && p.up < 1, JSON.stringify([aspect, p]))
    const nearest = Math.max(...seen.flatMap(p => [Math.abs(p.across), p.up]))
    assert.ok(nearest > .93, `${aspect}: ${nearest}`)  // and no further away than needed
  }
})

test('the left and the right side count the same (mirrored avatar)', () => {
  const at = side => distanceFor([{ side, up: .3, ahead: .3 }], TAN, 1.47)
  assert.equal(at(-.6), at(.6))
})

test('a sign inside the usual room does not move the camera', () => {
  const room = restingRoom(.654)
  const usual = distanceFor(room, TAN, 518 / 352)
  assert.equal(distanceFor([...room, { side: .45, up: .5, ahead: .2 }], TAN, 518 / 352), usual)
  assert.ok(distanceFor([...room, { side: .63, up: .4, ahead: .29 }], TAN, 518 / 352) > usual)
})

test('the step of the camera starts and stops softly and never goes back', () => {
  assert.equal(easeStep(0), 0)
  assert.equal(easeStep(1), 1)
  assert.equal(easeStep(-1), 0)
  assert.equal(easeStep(2), 1)
  assert.equal(easeStep(.5), .5)
  let last = 0
  for (let p = 0; p <= 1; p += .05) { const x = easeStep(p); assert.ok(x >= last); last = x }
  assert.ok(easeStep(.1) < .01 && easeStep(.9) > .99)
})

test('on Learn nearly every sign of the app\'s avatar fits without the camera stepping back', async () => {
  const dir = 'public/models/avatar/'
  if (!fs.existsSync(`${dir}avatar-manifest.json`)) return
  const { NodeIO } = await import('@gltf-transform/core')
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions')
  const { MeshoptDecoder } = await import('meshoptimizer')
  const { poseModel, jointPositions } = await import('../scripts/avatarPose.mjs')
  await MeshoptDecoder.ready
  const manifest = JSON.parse(fs.readFileSync(`${dir}avatar-manifest.json`, 'utf8'))
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
  const model = poseModel(await io.read(dir + manifest.file))
  const first = Object.values(manifest.clips)[0].clip
  const rest = jointPositions(model, first, 0)
  const [px, py, pz] = rest.get('pelvis')
  const waist = rest.get('spine')[1]
  const room = restingRoom(rest.get('head')[1] - py)
  const usual = distanceFor(room, TAN, 518 / 352)
  const wide = []
  for (const [label, { clip, duration }] of Object.entries(manifest.clips)) {
    let need = usual
    for (let t = 0; t <= duration; t += 1 / 6) {
      const at = jointPositions(model, clip, t)
      const points = []
      for (const side of ['.L', '.R']) for (const finger of ['thumb', 'index', 'middle', 'ring', 'pinky']) {
        const a = at.get(`${finger}_02${side}`), b = at.get(`${finger}_03${side}`)
        const long = 0.03 / Math.hypot(...b.map((x, i) => x - a[i]))
        const tip = b.map((x, i) => x + (x - a[i]) * long)
        if (tip[1] > waist) points.push({ side: tip[0] - px, up: tip[1] - waist, ahead: tip[2] - pz })
      }
      if (points.length) need = Math.max(need, distanceFor(points, TAN, 518 / 352))
    }
    if (need > usual * 1.005) wide.push([label, need / usual])
  }
  assert.ok(wide.length <= 3 && wide.every(([, more]) => more < 1.12), JSON.stringify(wide))
})
