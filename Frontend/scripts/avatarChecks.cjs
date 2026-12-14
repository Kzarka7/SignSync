// Checks for the avatar handoff (scripts/syncAvatar.mjs). Pure functions, no
// file access, so tests can feed them made-up inputs.
//
// The app depends on three things in the avatar file staying stable:
//   1. the skeleton (joint names and order): every sign clip animates bones by name;
//   2. one sign_<LABEL> clip per label in AVATAR_CLIP_LABELS (signCatalog.ts: signs + A-Z);
//   3. sensible clip lengths and file size.
// A change to (1) needs every sign re-baked on the new rig, so it is refused
// unless the caller passes acceptJointChange.

const SIGN_PREFIX = 'sign_'

/** Differences between two joint lists (names in skin order). */
function compareJoints(previous, next) {
  const prev = new Set(previous)
  const cur = new Set(next)
  const removed = previous.filter(name => !cur.has(name))
  const added = next.filter(name => !prev.has(name))
  const reordered = removed.length === 0 && added.length === 0 && previous.some((name, i) => next[i] !== name)
  return { removed, added, reordered, same: removed.length === 0 && added.length === 0 && !reordered }
}

/** Every catalog label needs a sign_ clip; every clip needs a catalog label. */
function checkClips(labels, clipNames) {
  const clipLabels = new Set()
  const notSign = []
  for (const name of clipNames) {
    if (name.startsWith(SIGN_PREFIX)) clipLabels.add(name.slice(SIGN_PREFIX.length))
    else notSign.push(name)
  }
  const wanted = new Set(labels)
  const missing = labels.filter(label => !clipLabels.has(label))
  const unknown = [...clipLabels].filter(label => !wanted.has(label))
  const duplicates = clipNames.filter((name, i) => clipNames.indexOf(name) !== i)
  return { missing, unknown, notSign, duplicates }
}

/** Lead-in / lead-out from the Blender sidecar, converted to seconds and clamped to the clip. */
function clipTiming(name, duration, sidecar, fps) {
  const entry = sidecar && sidecar.clips ? sidecar.clips[name] : undefined
  if (!entry || !Array.isArray(entry.lead) || entry.lead.length !== 2) return { leadIn: null, leadOut: null }
  const rate = sidecar.fps || fps
  const leadIn = Math.min(entry.lead[0] / rate, duration)
  const leadOut = Math.min(entry.lead[1] / rate, Math.max(0, duration - leadIn))
  return { leadIn: round(leadIn), leadOut: round(leadOut) }
}

const round = x => Math.round(x * 1000) / 1000

/**
 * All handoff checks. Returns { errors, warnings }: any error means the new
 * avatar must not replace the live one.
 */
// Limits for what compression may change in the rest mesh.
const MESH_LIMITS = { positionMm: 0.5, normalDeg: 2, weight: 0.01 }

function runChecks({ labels, clips, joints, previousJoints, bytes, maxBytes, acceptJointChange = false, maxError, maxErrorLimit, mesh }) {
  const errors = []
  const warnings = []

  const c = checkClips(labels, clips.map(clip => clip.name))
  if (c.missing.length) errors.push(`No clip for ${c.missing.length} catalog sign(s): ${c.missing.join(', ')}`)
  if (c.unknown.length) errors.push(`Clip(s) with no label in signCatalog.ts AVATAR_CLIP_LABELS: ${c.unknown.join(', ')}`)
  if (c.notSign.length) errors.push(`Animation(s) not named sign_*: ${c.notSign.join(', ')}`)
  if (c.duplicates.length) errors.push(`Duplicate clip name(s): ${c.duplicates.join(', ')}`)

  for (const clip of clips) {
    if (!(clip.duration > 0)) errors.push(`${clip.name} has no length (${clip.duration} s)`)
    else if (clip.duration > 20) warnings.push(`${clip.name} is unusually long (${clip.duration} s)`)
  }

  if (previousJoints) {
    const j = compareJoints(previousJoints, joints)
    if (!j.same) {
      const detail = [
        j.removed.length ? `removed: ${j.removed.join(', ')}` : '',
        j.added.length ? `added: ${j.added.join(', ')}` : '',
        j.reordered ? 'same names in a different order' : '',
      ].filter(Boolean).join('; ')
      if (acceptJointChange) warnings.push(`Skeleton changed (accepted): ${detail}`)
      else errors.push(`Skeleton changed since the last sync (${detail}). Re-bake every sign on the new rig, then run again with --accept-joint-change.`)
    }
  }

  if (bytes > maxBytes) errors.push(`Optimized file is ${(bytes / 1048576).toFixed(2)} MB, over the ${(maxBytes / 1048576).toFixed(2)} MB budget`)

  if (maxError != null && maxErrorLimit != null && maxError.mm > maxErrorLimit) {
    errors.push(`Compression moved ${maxError.joint} by ${maxError.mm.toFixed(2)} mm in ${maxError.clip} at ${maxError.time.toFixed(2)} s (limit ${maxErrorLimit} mm)`)
  }

  if (mesh) {
    if (mesh.countMismatch) errors.push('Compression changed the mesh layout (primitive or vertex count)')
    if (mesh.jointMismatches) errors.push(`Compression changed the bone binding of ${mesh.jointMismatches} vertices`)
    for (const [key, limit] of Object.entries(MESH_LIMITS)) {
      if (mesh[key] > limit) errors.push(`Compression changed the mesh ${key} by ${mesh[key].toFixed(3)} (limit ${limit})`)
    }
  }

  return { errors, warnings }
}

function buildManifest({ file, hash, bytes, sourceBytes, joints, clips, sidecar, fps, exportedAt, maxError, mesh }) {
  return {
    schema: 1,
    version: hash,
    file,
    bytes,
    sourceBytes,
    exportedAt,
    leads: Boolean(sidecar),
    accuracy: maxError ? {
      maxJointErrorMm: round(maxError.mm),
      worst: `${maxError.joint} in ${maxError.clip} at ${maxError.time.toFixed(2)} s`,
      ...(mesh ? { meshPositionMm: round(mesh.positionMm), meshNormalDeg: round(mesh.normalDeg), meshWeight: round(mesh.weight) } : {}),
    } : null,
    joints,
    clips: Object.fromEntries(clips
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(clip => [clip.name.slice(SIGN_PREFIX.length), { clip: clip.name, duration: round(clip.duration), ...clipTiming(clip.name, clip.duration, sidecar, fps) }])),
  }
}

module.exports = { SIGN_PREFIX, MESH_LIMITS, compareJoints, checkClips, clipTiming, runChecks, buildManifest }
