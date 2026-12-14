// SignSync: copy the Blender avatar into the app (avatar handoff, Stage 0 of
// "2026-12-09 Avatar Integration Plan").
//
//   npm run avatar:sync                      # from Frontend/
//   npm run avatar:sync -- --dry-run         # check and report, write nothing
//   npm run avatar:sync -- --src <glb> [--clips <json>] [--accept-joint-change]
//
// Reads blender/export/signsync_avatar.glb (and, when the Blender lane writes
// it, signsync_avatar.clips.json with each sign's lead-in/out frames), makes
// it smaller, checks it, and only then writes:
//   public/models/avatar/signsync_avatar.<hash>.glb
//   public/models/avatar/avatar-manifest.json
// Any failed check writes nothing, so the app keeps the last good avatar.
// The app reads only the manifest; it never reads blender/.

import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { dedup, prune, resample } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { maxJointError, meshError, poseModel } from './avatarPose.mjs'

const require = createRequire(import.meta.url)
const { runChecks, buildManifest } = require('./avatarChecks.cjs')
const loadTypeScript = require('./loadTypeScript.cjs')

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULTS = {
  src: path.resolve(FRONTEND, '../blender/export/signsync_avatar.glb'),
  out: path.join(FRONTEND, 'public/models/avatar'),
  maxMb: 4,
  maxErrorMm: 1,   // largest joint movement compression may cause, anywhere in any sign
  restEps: 1e-5,   // a channel this close to the bone's rest value in every clip is dropped
  fps: 30,
}
const BASENAME = 'signsync_avatar'
const MANIFEST = 'avatar-manifest.json'

function parseArgs(argv) {
  const args = { ...DEFAULTS, dryRun: false, acceptJointChange: false, clips: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[++i] }
    if (a === '--src') args.src = path.resolve(next())
    else if (a === '--clips') args.clips = path.resolve(next())
    else if (a === '--out') args.out = path.resolve(next())
    else if (a === '--max-mb') args.maxMb = Number(next())
    else if (a === '--max-error-mm') args.maxErrorMm = Number(next())
    else if (a === '--dry-run') args.dryRun = true
    else if (a === '--accept-joint-change') args.acceptJointChange = true
    else throw new Error(`Unknown option ${a}`)
  }
  args.clips ??= args.src.replace(/\.glb$/i, '.clips.json')
  return args
}

/**
 * Remove (node, path) channels whose values equal the bone's rest value in
 * every clip. Dropping a channel only when it is at rest in ALL clips keeps
 * crossfades safe: three.js leaves an unanimated property at its last value,
 * which is then always the rest value.
 */
function dropRestChannels(doc, eps) {
  const groups = new Map()
  for (const anim of doc.getRoot().listAnimations()) {
    for (const channel of anim.listChannels()) {
      const key = `${channel.getTargetNode()?.getName()}|${channel.getTargetPath()}`
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(channel)
    }
  }
  let dropped = 0
  for (const channels of groups.values()) {
    const node = channels[0].getTargetNode()
    const pathName = channels[0].getTargetPath()
    if (!node || !['translation', 'rotation', 'scale'].includes(pathName)) continue
    const rest = pathName === 'translation' ? node.getTranslation() : pathName === 'rotation' ? node.getRotation() : node.getScale()
    const atRest = channels.every(channel => {
      const out = channel.getSampler().getOutput()
      for (let i = 0; i < out.getCount(); i++) {
        const v = out.getElement(i, [])
        // q and -q are the same rotation
        const sign = pathName === 'rotation' && v.reduce((s, x, k) => s + x * rest[k], 0) < 0 ? -1 : 1
        if (v.some((x, k) => Math.abs(sign * x - rest[k]) > eps)) return false
      }
      return true
    })
    if (!atRest) continue
    for (const channel of channels) {
      const sampler = channel.getSampler()
      channel.dispose()
      if (sampler.listParents().every(p => p.propertyType === 'Root')) sampler.dispose()
      dropped++
    }
  }
  return dropped
}

function clipInfo(doc) {
  return doc.getRoot().listAnimations().map(anim => {
    let duration = 0
    for (const sampler of anim.listSamplers()) {
      const input = sampler.getInput().getArray()
      duration = Math.max(duration, input[input.length - 1])
    }
    return { name: anim.getName(), duration }
  })
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!fs.existsSync(args.src)) throw new Error(`Avatar not found: ${args.src}`)

  await MeshoptDecoder.ready
  await MeshoptEncoder.ready
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })

  const sourceBytes = fs.statSync(args.src).size
  const original = await io.read(args.src)
  const doc = await io.read(args.src)

  // 1. Make it smaller.
  const dropped = dropRestChannels(doc, args.restEps)
  await doc.transform(resample({ tolerance: 1e-4 }), dedup(), prune())
  doc.createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
  const bytes = Buffer.from(await io.writeBinary(doc))

  // 2. Measure what compression changed: re-read the written bytes, compare joints.
  const optimized = await io.readBinary(new Uint8Array(bytes))
  const maxError = maxJointError(poseModel(original), poseModel(optimized))
  const mesh = meshError(original, optimized)

  // 3. Check against the app's sign list and the last synced skeleton.
  const { AVATAR_CLIP_LABELS } = loadTypeScript(path.join(FRONTEND, 'src/services/signs/signCatalog.ts'))
  const clips = clipInfo(optimized)
  const joints = poseModel(optimized).joints
  const previous = readJson(path.join(args.out, MANIFEST))
  const sidecar = readJson(args.clips)
  const { errors, warnings } = runChecks({
    labels: [...AVATAR_CLIP_LABELS],
    clips,
    joints,
    previousJoints: previous?.joints ?? null,
    bytes: bytes.length,
    maxBytes: args.maxMb * 1048576,
    acceptJointChange: args.acceptJointChange,
    maxError,
    maxErrorLimit: args.maxErrorMm,
    mesh,
  })
  if (!sidecar) warnings.push(`No clip sidecar at ${path.relative(FRONTEND, args.clips)}: lead-in/out times left empty (signs will start and end at rest)`)

  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 8)
  const file = `${BASENAME}.${hash}.glb`
  const mb = n => (n / 1048576).toFixed(2) + ' MB'
  console.log(`Source     ${path.relative(FRONTEND, args.src)}  ${mb(sourceBytes)}`)
  console.log(`Optimized  ${file}  ${mb(bytes.length)}  (${dropped} at-rest channels dropped)`)
  console.log(`Skeleton   ${joints.length} joints${previous ? (previous.joints?.join() === joints.join() ? ', same as last sync' : ', CHANGED') : ', first sync'}`)
  console.log(`Clips      ${clips.length}`)
  console.log(`Accuracy   largest joint shift ${maxError.mm.toFixed(3)} mm (${maxError.joint}, ${maxError.clip} at ${maxError.time.toFixed(2)} s)`)
  console.log(`Mesh       position ${mesh.positionMm.toFixed(3)} mm, normal ${mesh.normalDeg.toFixed(2)} deg, weight ${mesh.weight.toFixed(4)}, binding changes ${mesh.jointMismatches}`)
  for (const w of warnings) console.log(`warning:   ${w}`)
  for (const e of errors) console.error(`ERROR:     ${e}`)

  if (errors.length) {
    console.error('Nothing written; the app keeps its current avatar.')
    process.exitCode = 1
    return
  }
  if (args.dryRun) {
    console.log('Dry run: checks passed, nothing written.')
    return
  }

  const manifest = buildManifest({
    file, hash, bytes: bytes.length, sourceBytes, joints, clips, sidecar, fps: DEFAULTS.fps,
    exportedAt: fs.statSync(args.src).mtime.toISOString(), maxError, mesh,
  })
  fs.mkdirSync(args.out, { recursive: true })
  fs.writeFileSync(path.join(args.out, file), bytes)
  fs.writeFileSync(path.join(args.out, MANIFEST), JSON.stringify(manifest, null, 2) + '\n')
  for (const old of fs.readdirSync(args.out)) {
    if (old !== file && old.startsWith(BASENAME + '.') && old.endsWith('.glb')) fs.rmSync(path.join(args.out, old))
  }
  console.log(`Wrote ${path.relative(FRONTEND, path.join(args.out, file))} and ${MANIFEST}`)
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
