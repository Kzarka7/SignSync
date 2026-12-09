// Forward kinematics on a glTF-Transform document: world positions of every
// joint at a time in a clip. Used by syncAvatar.mjs to measure how far
// compression moved any joint (original vs optimized file).

const EPS = 1e-12

function slerp(a, b, t) {
  let [ax, ay, az, aw] = a
  let [bx, by, bz, bw] = b
  let cos = ax * bx + ay * by + az * bz + aw * bw
  if (cos < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; cos = -cos }
  let k0 = 1 - t, k1 = t
  if (cos < 0.9995) {
    const omega = Math.acos(cos)
    const sin = Math.sin(omega)
    k0 = Math.sin((1 - t) * omega) / sin
    k1 = Math.sin(t * omega) / sin
  }
  const out = [k0 * ax + k1 * bx, k0 * ay + k1 * by, k0 * az + k1 * bz, k0 * aw + k1 * bw]
  const len = Math.hypot(...out) || 1
  return out.map(v => v / len)
}

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

/** Sample one channel (LINEAR or STEP) at time t. */
function sampleChannel(channel, t) {
  const sampler = channel.getSampler()
  const input = sampler.getInput().getArray()
  const output = sampler.getOutput()
  const n = input.length
  const get = i => output.getElement(i, [])
  if (t <= input[0]) return get(0)
  if (t >= input[n - 1]) return get(n - 1)
  let lo = 0, hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (input[mid] <= t) lo = mid
    else hi = mid
  }
  if (sampler.getInterpolation() === 'STEP') return get(lo)
  const span = input[hi] - input[lo]
  const u = span > EPS ? (t - input[lo]) / span : 0
  return channel.getTargetPath() === 'rotation' ? slerp(get(lo), get(hi), u) : lerp(get(lo), get(hi), u)
}

// 4x4 column-major, like glTF.
function compose([tx, ty, tz], [x, y, z, w], [sx, sy, sz]) {
  const x2 = x + x, y2 = y + y, z2 = z + z
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2
  const wx = w * x2, wy = w * y2, wz = w * z2
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ]
}

function multiply(a, b) {
  const out = new Array(16)
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]
      out[c * 4 + r] = s
    }
  }
  return out
}

/** A posable view of a document: name -> node, rest TRS, clips by name. */
export function poseModel(doc) {
  const root = doc.getRoot()
  const nodes = root.listNodes()
  const byName = new Map(nodes.map(node => [node.getName(), node]))
  const clips = new Map(root.listAnimations().map(anim => [anim.getName(), anim]))
  const joints = root.listSkins()[0].listJoints().map(node => node.getName())
  return { nodes, byName, clips, joints }
}

/** World position of every joint at time t of the named clip. */
export function jointPositions(model, clipName, t) {
  const local = new Map()
  for (const node of model.nodes) {
    local.set(node, { translation: node.getTranslation(), rotation: node.getRotation(), scale: node.getScale() })
  }
  const anim = model.clips.get(clipName)
  if (anim) {
    for (const channel of anim.listChannels()) {
      const node = channel.getTargetNode()
      const path = channel.getTargetPath()
      if (!node || !local.has(node) || !['translation', 'rotation', 'scale'].includes(path)) continue
      local.get(node)[path] = sampleChannel(channel, t)
    }
  }
  const world = new Map()
  const worldOf = node => {
    if (world.has(node)) return world.get(node)
    const l = local.get(node)
    const m = compose(l.translation, l.rotation, l.scale)
    const parent = node.getParentNode()
    const w = parent ? multiply(worldOf(parent), m) : m
    world.set(node, w)
    return w
  }
  const out = new Map()
  for (const name of model.joints) {
    const w = worldOf(model.byName.get(name))
    out.set(name, [w[12], w[13], w[14]])
  }
  return out
}

/** Keyframe times of a clip (union of all its channel inputs, deduplicated). */
export function clipTimes(model, clipName) {
  const times = new Set()
  for (const channel of model.clips.get(clipName).listChannels()) {
    for (const t of channel.getSampler().getInput().getArray()) times.add(Math.round(t * 1e5) / 1e5)
  }
  return [...times].sort((a, b) => a - b)
}

/**
 * Rest-mesh differences between two documents, primitive by primitive:
 * vertex position (mm), normal (degrees), skin weight (absolute), and joint
 * indices (must match exactly). Vertex order must be unchanged.
 */
export function meshError(reference, candidate) {
  const prims = doc => doc.getRoot().listMeshes().flatMap(mesh => mesh.listPrimitives())
  const a = prims(reference)
  const b = prims(candidate)
  const out = { positionMm: 0, normalDeg: 0, weight: 0, jointMismatches: 0, countMismatch: a.length !== b.length }
  for (let p = 0; p < Math.min(a.length, b.length); p++) {
    const attr = (prim, name) => prim.getAttribute(name)
    const count = attr(a[p], 'POSITION').getCount()
    if (attr(b[p], 'POSITION').getCount() !== count) { out.countMismatch = true; continue }
    for (let i = 0; i < count; i++) {
      const pa = attr(a[p], 'POSITION').getElement(i, [])
      const pb = attr(b[p], 'POSITION').getElement(i, [])
      out.positionMm = Math.max(out.positionMm, Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]) * 1000)
      if (attr(a[p], 'NORMAL') && attr(b[p], 'NORMAL')) {
        const na = attr(a[p], 'NORMAL').getElement(i, [])
        const nb = attr(b[p], 'NORMAL').getElement(i, [])
        const dot = (na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2]) / ((Math.hypot(...na) * Math.hypot(...nb)) || 1)
        out.normalDeg = Math.max(out.normalDeg, Math.acos(Math.min(1, Math.max(-1, dot))) * 180 / Math.PI)
      }
      for (const set of ['WEIGHTS_0', 'WEIGHTS_1']) {
        if (!attr(a[p], set) || !attr(b[p], set)) continue
        const wa = attr(a[p], set).getElement(i, [])
        const wb = attr(b[p], set).getElement(i, [])
        wa.forEach((w, k) => { out.weight = Math.max(out.weight, Math.abs(w - wb[k])) })
      }
      for (const set of ['JOINTS_0', 'JOINTS_1']) {
        if (!attr(a[p], set) || !attr(b[p], set)) continue
        const ja = attr(a[p], set).getElement(i, [])
        const jb = attr(b[p], set).getElement(i, [])
        if (ja.some((j, k) => j !== jb[k])) out.jointMismatches++
      }
    }
  }
  return out
}

/**
 * Largest joint displacement (mm) between two models over every keyframe time
 * of every clip of the reference model.
 */
export function maxJointError(reference, candidate) {
  let worst = { mm: 0, joint: '', clip: '', time: 0 }
  for (const clipName of reference.clips.keys()) {
    for (const t of clipTimes(reference, clipName)) {
      const a = jointPositions(reference, clipName, t)
      const b = jointPositions(candidate, clipName, t)
      for (const [joint, pa] of a) {
        const pb = b.get(joint)
        const mm = pb ? Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]) * 1000 : Infinity
        if (mm > worst.mm) worst = { mm, joint, clip: clipName, time: t }
      }
    }
  }
  return worst
}
