const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

function load(relative, mocks = {}, globals = {}) {
  const cache = new Map()
  function moduleAt(file) {
    if (cache.has(file)) return cache.get(file)
    const exports = {}; cache.set(file, exports)
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    }).outputText
    vm.runInNewContext(code, { exports, console, setTimeout, clearTimeout, DOMException, ...globals,
      require: name => name in mocks ? mocks[name] : name.startsWith('.') ? moduleAt(path.resolve(path.dirname(file), name + '.ts')) : require(name),
    })
    return exports
  }
  return moduleAt(path.resolve(__dirname, '../src', relative + '.ts'))
}
function sample(timestamp = 0) {
  const point = { x: .5, y: .5, z: 0, visibility: 1 }
  const pose = Object.fromEntries(['nose', 'leftShoulder', 'rightShoulder', 'leftElbow', 'rightElbow', 'leftWrist', 'rightWrist', 'leftHip', 'rightHip'].map(key => [key, { ...point }]))
  pose.leftShoulder.x = .35; pose.rightShoulder.x = .65
  return { timestamp, raw: { timestamp, pose, leftHand: Array.from({ length: 21 }, () => ({ ...point })), rightHand: null } }
}
const { assessVideoQuality } = load('services/dataset/videoQuality')
const { stabilizeLowLightFrames } = load('services/dataset/lowLightTracking')

test('low-light cleanup rejects a transient hand and arm jump even when both follow the same shadow', () => {
  const frames = [0, 33, 66].map(time => {
    const frame = sample(time)
    frame.raw.leftHand = null
    frame.raw.pose.leftElbow.x = .24; frame.raw.pose.leftWrist.x = .18
    frame.raw.pose.rightWrist.x = .62
    return frame
  })
  const middle = frames[1].raw
  middle.pose.leftElbow.x = .51; middle.pose.leftWrist.x = .93
  middle.leftHand = hand(.93, 'Left').landmarks
  const cleaned = stabilizeLowLightFrames(frames, 1)
  assert.equal(cleaned[1].raw.leftHand, null)
  assert.equal(cleaned[1].raw.pose.leftWrist.x, .18)
  assert.equal(cleaned[1].raw.pose.leftWrist.visibility, 0)
  assert.equal(cleaned[1].lowLightFinding.suspectArm, true)
  assert.equal(cleaned[1].lowLightFinding.rejectedHand, true)
  assert.equal(middle.pose.leftWrist.x, .93)
  assert.ok(middle.leftHand)
  assert.equal(stabilizeLowLightFrames([frames[0], frames[1]], 1)[1].raw.leftHand, middle.leftHand)
  const shadowRun = stabilizeLowLightFrames([
    frames[0], frames[1], { ...frames[1], timestamp: 66 }, { ...frames[2], timestamp: 99 },
  ], 1)
  assert.ok(shadowRun.slice(1, 3).every(frame => frame.lowLightFinding.rejectedHand && frame.raw.leftHand === null))
})

test('low-light cleanup damps a steady fingertip wobble and preserves deliberate finger motion and gaps', () => {
  const frames = [0, 33, 66].map(time => {
    const frame = sample(time)
    frame.raw.leftHand[9].y = .4
    return frame
  })
  frames[1].raw.leftHand[8].x = .51
  frames[0].raw.leftHand[12].x = .48
  frames[1].raw.leftHand[12].x = .49
  frames[2].raw.leftHand[12].x = .5
  const cleaned = stabilizeLowLightFrames(frames, 1)
  assert.ok(cleaned[1].raw.leftHand[8].x < .51)
  assert.equal(cleaned[1].raw.leftHand[12].x, .49)
  frames[2].raw.leftHand = null
  assert.equal(stabilizeLowLightFrames(frames, 1)[2].raw.leftHand, null)
  assert.equal(stabilizeLowLightFrames(frames, 1)[1].raw.leftHand[8].x, .51)
})

test('low-light input lifts dark footage without changing its image dimensions', () => {
  let level = 175
  const probe = { drawImage() {}, getImageData: () => ({ data: Uint8ClampedArray.from([level, level, level, 255]) }) }
  const output = { filter: 'none', drawImage() {} }
  let canvasCount = 0
  const { createLowLightInput } = load('services/dataset/lowLightTracking', {}, {
    document: { createElement: () => ({ getContext: () => canvasCount++ === 0 ? probe : output }) },
  })
  const prepare = createLowLightInput()
  const source = { width: 540, height: 960 }
  assert.equal(prepare(source), source)
  level = 60
  const enhanced = prepare(source)
  assert.notEqual(enhanced, source)
  assert.equal(enhanced.width, source.width)
  assert.equal(enhanced.height, source.height)
  assert.match(output.filter, /brightness\(1\.100\)/)
})

const { assignVideoHands, createStreamingHandAssignment, summarizeHandAssignments } = load('services/dataset/videoHandAssignment')
const { detectVideoHandContact, handProximity } = load('services/dataset/videoHandOverlap')
function hand(x, handedness, score = .99) {
  return { handedness, score, landmarks: Array.from({ length: 21 }, () => ({ x, y: .5, z: 0 })) }
}
function handObservation(timestamp, hands, wrists) {
  const frame = sample(timestamp)
  frame.raw.leftHand = null
  frame.raw.pose = wrists ? frame.raw.pose : null
  if (wrists) {
    frame.raw.pose.leftWrist.x = wrists[0]
    frame.raw.pose.rightWrist.x = wrists[1]
  }
  return { frame, hands }
}

test('two-hand proximity keeps the aspect-corrected cutoffs and gives later contact precedence', () => {
  const left = hand(0, 'Left').landmarks
  const touching = hand(.002, 'Right').landmarks
  const near = hand(.005, 'Right').landmarks
  const separated = hand(.006, 'Right').landmarks
  assert.equal(handProximity(left, touching, 2), 'overlap')
  assert.equal(handProximity(left, near, 2), 'near')
  assert.equal(handProximity(left, separated, 2), undefined)
  near[20].x = 0
  assert.equal(handProximity(left, near, 2), 'overlap')
  assert.equal(handProximity(near, left, 2), 'overlap')
})

test('streaming assignment drops a second detection of the same hand but keeps two touching hands', () => {
  const spread = (x, handedness, score) => ({ handedness, score, landmarks: Array.from({ length: 21 },
    (_, joint) => ({ x: x + (joint % 5) * .02, y: .4 + Math.floor(joint / 5) * .03, z: 0 })) })
  const run = hands => createStreamingHandAssignment()(handObservation(0, hands).frame.raw, {
    landmarks: hands.map(hand => hand.landmarks),
    handedness: hands.map(hand => [{ categoryName: hand.handedness, score: hand.score }]),
  }, 16 / 9)
  const fresh = spread(.5, 'Right', .95), trailing = spread(.503, 'Right', .7)
  const duplicate = run([trailing, fresh])
  assert.equal(duplicate.rightHand, fresh.landmarks)
  assert.equal(duplicate.leftHand, null)
  const touching = run([spread(.42, 'Left', .9), spread(.5, 'Right', .9)])
  assert.ok(touching.leftHand && touching.rightHand)
})

test('streaming assignment keeps both hands through duplicate labels, leaves occlusions missing, and resets after a gap', () => {
  const assign = createStreamingHandAssignment()
  function next(timestamp, hands) {
    const result = { landmarks: hands.map(hand => hand.landmarks),
      handedness: hands.map(hand => [{ categoryName: hand.handedness, score: hand.score }]) }
    return assign(handObservation(timestamp, hands).frame.raw, result, 16 / 9)
  }
  const left = hand(.4, 'Left'), right = hand(.6, 'Right')
  left.landmarks[8] = { x: .5, y: .5, z: 0 }
  right.landmarks[8] = { x: .5, y: .5, z: 0 }
  assert.equal(next(0, [right, left]).rightHand, right.landmarks)
  const contact = next(33, [left, { ...right, handedness: 'Left' }])
  assert.equal(contact.leftHand, left.landmarks)
  assert.equal(contact.rightHand, right.landmarks)
  const occluded = next(66, [{ ...right, handedness: 'Left' }])
  assert.equal(occluded.leftHand, null)
  assert.equal(occluded.rightHand, right.landmarks)
  const lost = next(99, [])
  assert.equal(lost.leftHand, null)
  assert.equal(lost.rightHand, null)
  // A short dropout keeps the side; after the track has expired the label decides again.
  assert.equal(next(300, [{ ...right, handedness: 'Left' }]).rightHand, right.landmarks)
  assert.equal(next(900, [{ ...right, handedness: 'Left' }]).leftHand, right.landmarks)
})

function movingHand(cx, cy, handedness, score = .95) {
  // A plausible 21-point hand with a palm of about 0.1 frame heights.
  const offsets = [[0, .06], [-.03, .04], [-.045, .02], [-.055, 0], [-.06, -.02], [-.02, -.01], [-.022, -.04], [-.023, -.06], [-.024, -.08],
    [0, -.015], [0, -.045], [0, -.07], [0, -.09], [.02, -.01], [.021, -.04], [.022, -.06], [.023, -.08], [.035, 0], [.037, -.025], [.038, -.04], [.039, -.055]]
  return { handedness, score, landmarks: offsets.map(([dx, dy]) => ({ x: cx + dx, y: cy + dy, z: 0 })) }
}
function liveResult(hands) {
  return { landmarks: hands.map(hand => hand.landmarks), handedness: hands.map(hand => [{ categoryName: hand.handedness, score: hand.score }]) }
}
function livePose(leftWrist, rightWrist) {
  const point = (x, y, visibility = .99) => ({ x, y, z: 0, visibility })
  return { nose: point(.5, .2), leftShoulder: point(.62, .45), rightShoulder: point(.38, .45), leftElbow: point(.68, .65), rightElbow: point(.32, .65),
    leftWrist: leftWrist ? point(...leftWrist) : point(.7, .9, .1), rightWrist: rightWrist ? point(...rightWrist) : point(.3, .9, .1),
    leftHip: point(.6, .95), rightHip: point(.4, .95) }
}

test('streaming assignment keeps one fast-moving hand on its side through flickering labels and dropouts', () => {
  const assign = createStreamingHandAssignment()
  const flips = new Set([3, 4, 7, 9, 10, 14, 15, 16])
  const dropped = new Set([5, 6, 11, 12])
  let sides = []
  for (let index = 0; index < 20; index++) {
    // Sweeps 0.04 of the frame width per 33 ms frame (the full width in under a second).
    const hand = movingHand(.1 + .04 * index, .5, flips.has(index) ? 'Left' : 'Right', .9)
    const sample = { timestamp: index * 33, leftHand: null, rightHand: null, pose: null }
    const result = assign(sample, liveResult(dropped.has(index) ? [] : [hand]), 16 / 9, false)
    if (!dropped.has(index)) sides.push(result.rightHand ? 'Right' : result.leftHand ? 'Left' : 'none')
  }
  assert.deepEqual([...new Set(sides)], ['Right'])
})

test('streaming assignment starts a new hand on its body side despite a confident wrong label', () => {
  const assign = createStreamingHandAssignment()
  const sides = []
  for (let index = 0; index < 16; index++) {
    // Starts with a confident wrong label and no fresh pose, then the label and pose agree on Left.
    // The hand is well off the midline on the pose left shoulder's side, so it never takes the Right slot.
    const hand = movingHand(.7, .5, index < 2 ? 'Right' : 'Left', .95)
    const fresh = index % 4 === 3
    const pose = livePose([.7, .56], null)
    const result = assign({ timestamp: index * 33, leftHand: null, rightHand: null, pose }, liveResult([hand]), 16 / 9, fresh)
    sides.push(result.leftHand ? 'Left' : 'Right')
  }
  assert.deepEqual([...new Set(sides)], ['Left'])
})

test('streaming assignment uses the body side only for new hands and leaves the midline to the label', () => {
  const frame = (timestamp, pose = livePose(null, null)) => ({ timestamp, leftHand: null, rightHand: null, pose })
  // Pose wrists are not visible, as in dim light; the shoulders still are.
  const offSide = createStreamingHandAssignment()(frame(0), liveResult([movingHand(.75, .5, 'Right', .97)]), 16 / 9)
  assert.ok(offSide.leftHand && !offSide.rightHand)
  const midline = createStreamingHandAssignment()(frame(0), liveResult([movingHand(.52, .5, 'Right', .97)]), 16 / 9)
  assert.ok(midline.rightHand && !midline.leftHand)
  const noShoulders = livePose(null, null)
  noShoulders.leftShoulder.visibility = noShoulders.rightShoulder.visibility = .1
  const withoutBody = createStreamingHandAssignment()(frame(0, noShoulders), liveResult([movingHand(.75, .5, 'Right', .97)]), 16 / 9)
  assert.ok(withoutBody.rightHand && !withoutBody.leftHand)

  // A tracked hand keeps its slot while it crosses the midline during a sign.
  const assign = createStreamingHandAssignment()
  const sides = []
  for (let index = 0; index < 12; index++) {
    const result = assign(frame(index * 50), liveResult([movingHand(.6 - .03 * index, .5, 'Left', .9)]), 16 / 9)
    sides.push(result.leftHand ? 'Left' : 'Right')
  }
  assert.deepEqual([...new Set(sides)], ['Left'])
})

test('streaming assignment uses dim and cached pose wrists against a wrong label near the midline', () => {
  // Near the midline the body side gives no evidence; the wrists are dim (0.3) and the pose is 200 ms old.
  const dimPose = livePose([.53, .56], [.3, .85])
  dimPose.leftWrist.visibility = dimPose.rightWrist.visibility = .3
  const hand = movingHand(.53, .5, 'Right', .95)
  const frame = { timestamp: 0, leftHand: null, rightHand: null, pose: dimPose }
  const withAge = createStreamingHandAssignment()(frame, liveResult([hand]), 16 / 9, 200)
  assert.ok(withAge.leftHand && !withAge.rightHand)
  // Ignoring pose wrists, the label decides.
  const withoutPose = createStreamingHandAssignment()(frame, liveResult([hand]), 16 / 9, false)
  assert.ok(withoutPose.rightHand && !withoutPose.leftHand)
  // A hand far from both pose wrists is not one the pose located, so the label decides.
  const lostPose = livePose([.9, .1], [.95, .15])
  lostPose.leftWrist.visibility = lostPose.rightWrist.visibility = .9
  const unrelated = createStreamingHandAssignment()({ ...frame, pose: lostPose }, liveResult([movingHand(.5, .6, 'Right', .95)]), 16 / 9, 0)
  assert.ok(unrelated.rightHand && !unrelated.leftHand)
})

test('video hand assignment starts a hand on its body side and follows dim pose wrists', () => {
  const frame = (timestamp, wrists, visibility) => {
    const item = sample(timestamp)
    item.raw.leftHand = null
    item.raw.pose.leftWrist.x = wrists[0]; item.raw.pose.rightWrist.x = wrists[1]
    item.raw.pose.leftWrist.visibility = item.raw.pose.rightWrist.visibility = visibility
    return item
  }
  // This fixture's left shoulder is at x 0.35. A hand appearing at 0.2 with a confident
  // Right label and no usable wrists goes to the Left slot.
  const start = assignVideoHands([0, 33].map(time => ({ frame: frame(time, [.5, .5], .05), hands: [hand(.2, 'Right')] })))
  assert.ok(start.every(item => item.raw.leftHand && !item.raw.rightHand))
  // Dim wrists (0.4) next to the hand keep it on the wrist's side through a whole clip of wrong labels.
  const dim = assignVideoHands([0, 33, 66, 99, 132, 165].map(time => ({ frame: frame(time, [.47, .7], .4), hands: [hand(.47, 'Right')] })))
  assert.ok(dim.every(item => item.raw.leftHand && !item.raw.rightHand))
})

test('streaming assignment drops a misshapen second copy of one hand at the same pose wrist', () => {
  const run = (hands, pose) => createStreamingHandAssignment()({ timestamp: 0, leftHand: null, rightHand: null, pose }, liveResult(hands), 16 / 9)
  const real = movingHand(.7, .5, 'Left', .95)
  // A trailing copy: offset and partly curled, so the all-joint duplicate check does not match it.
  const trailing = movingHand(.73, .53, 'Left', .7)
  trailing.landmarks = trailing.landmarks.map((point, joint) => joint > 4 && joint % 4 === 0 ? { ...point, y: point.y + .05 } : point)
  const ghost = run([trailing, real], livePose([.7, .56], [.3, .8]))
  assert.equal(ghost.leftHand, real.landmarks)
  assert.equal(ghost.rightHand, null)

  // Two real hands meeting bring both pose wrists along, so both are kept.
  const touching = run([movingHand(.53, .5, 'Left', .9), movingHand(.47, .5, 'Right', .9)], livePose([.53, .56], [.47, .56]))
  assert.ok(touching.leftHand && touching.rightHand)
  // One hand signing: the resting wrist is low and dim (0.1) but far away, so the copy is still dropped.
  const oneHand = run([trailing, real], livePose([.7, .56], null))
  assert.equal(oneHand.leftHand, real.landmarks)
  assert.equal(oneHand.rightHand, null)
  // An occluded second wrist placed at the hands (a contact sign) keeps both hands.
  const occludedPose = livePose([.7, .56], [.72, .55])
  occludedPose.rightWrist.visibility = .1
  const occluded = run([trailing, real], occludedPose)
  assert.ok(occluded.leftHand && occluded.rightHand)
  // Without a confidently placed own wrist, or with an old pose, the check does not apply.
  const dimOwn = livePose([.7, .56], null)
  dimOwn.leftWrist.visibility = .3
  const unsure = run([trailing, real], dimOwn)
  assert.ok(unsure.leftHand && unsure.rightHand)
  const stale = createStreamingHandAssignment()({ timestamp: 0, leftHand: null, rightHand: null, pose: livePose([.7, .56], [.3, .8]) },
    liveResult([trailing, real]), 16 / 9, 400)
  assert.ok(stale.leftHand && stale.rightHand)
})


test('video hand assignment corrects a brief label flip without filling missing frames', () => {
  const observations = [
    handObservation(0, [hand(.4, 'Right')]),
    handObservation(33, [hand(.42, 'Right')]),
    handObservation(66, [hand(.44, 'Left')]),
    handObservation(99, []),
    handObservation(132, [hand(.46, 'Right')]),
    handObservation(165, [hand(.48, 'Right')]),
    handObservation(450, [hand(.48, 'Left')]),
  ]
  const frames = assignVideoHands(observations)
  assert.equal(frames[2].raw.rightHand, observations[2].hands[0].landmarks)
  assert.equal(frames[2].raw.leftHand, null)
  assert.equal(frames[3].raw.rightHand, null)
  assert.equal(frames[6].raw.leftHand, observations[6].hands[0].landmarks)
  assert.equal(summarizeHandAssignments(frames).correctedFrames, 1)
})

test('video hand assignment retains both detections when their labels collide and marks overlapping wrists', () => {
  const observations = [
    handObservation(0, [hand(.35, 'Left'), hand(.65, 'Right')], [.35, .65]),
    handObservation(33, [hand(.42, 'Left'), hand(.58, 'Left')], [.42, .58]),
    handObservation(66, [hand(.49, 'Left'), hand(.51, 'Right')], [.49, .51]),
    handObservation(99, [hand(.44, 'Right'), hand(.56, 'Left')], [.56, .44]),
    handObservation(132, [hand(.37, 'Right'), hand(.63, 'Left')], [.63, .37]),
  ]
  const frames = assignVideoHands(observations)
  assert.equal(frames[1].raw.rightHand, observations[1].hands[1].landmarks)
  assert.equal(frames[1].raw.leftHand, observations[1].hands[0].landmarks)
  assert.equal(frames[2].handAssignment.uncertain, true)
  assert.equal(frames[3].raw.leftHand, observations[3].hands[1].landmarks)
  assert.equal(frames[4].raw.rightHand, observations[4].hands[0].landmarks)
})

test('video hand contact detects crossing fingers with separated wrists and a brief occlusion', () => {
  const left = hand(.3, 'Left'), right = hand(.7, 'Right')
  left.landmarks[7] = { x: .42, y: .35, z: 0 }
  left.landmarks[8] = { x: .58, y: .35, z: 0 }
  right.landmarks[7] = { x: .5, y: .45, z: 0 }
  right.landmarks[8] = { x: .5, y: .25, z: 0 }
  const observations = [
    handObservation(0, [left, right]), handObservation(33, [left]), handObservation(66, [left, right]),
    handObservation(400, [left]), handObservation(433, [left, right]),
  ]
  const original = assignVideoHands(observations)
  const contact = detectVideoHandContact(original, 16 / 9)
  assert.deepEqual(Array.from(contact), ['overlap', 'possible-occlusion', 'overlap', undefined, 'overlap'])
  const corrected = assignVideoHands(observations, contact)
  assert.equal(corrected[1].raw.leftHand, left.landmarks)
  assert.equal(corrected[1].raw.rightHand, null)
  assert.equal(corrected[1].handAssignment.uncertain, true)
  assert.equal(original[1].handAssignment, undefined)
})

test('separated hands and a brief ordinary tracking dropout do not count as contact', () => {
  const left = hand(.25, 'Left'), right = hand(.75, 'Right')
  const frames = assignVideoHands([handObservation(0, [left, right]), handObservation(33, [left]), handObservation(66, [left, right])])
  assert.ok(detectVideoHandContact(frames, 9 / 16).every(value => value === undefined))
})

test('stationary trim isolates the hold between observed entry and exit motion', () => {
  const { stationarySignInterval } = load('services/dataset/videoDiagnostics')
  const rest = Array(12).fill(.9)
  const performance = [.86, .76, .66, .56, .5, ...Array.from({ length: 9 }, (_, i) => .5 + (i % 2) * .001),
    .55, .65, .75, .85, .9]
  const framesFor = heights => heights.map((y, i) => {
    const frame = sample(i * 1000 / 30)
    frame.raw.pose.rightWrist.y = .9
    frame.raw.leftHand = y === null ? null : frame.raw.leftHand.map(point => ({ ...point, y }))
    return frame
  })
  const frames = framesFor([...rest, ...performance, ...rest])
  const interval = stationarySignInterval(frames, frames.length / 30)
  assert.equal(interval.start, frames[17].timestamp / 1000)
  assert.equal(interval.end, frames[26].timestamp / 1000)
  const repeated = framesFor([...rest, ...performance, ...rest, ...performance, ...rest])
  assert.equal(stationarySignInterval(repeated, repeated.length / 30), null)
  const dropout = framesFor([...rest, ...performance, ...rest])
  dropout[21].raw.leftHand = null
  assert.equal(stationarySignInterval(dropout, dropout.length / 30), null)
})

const { snapCachedInterval, trimProcessedVideo } = load('services/dataset/videoTrim', {}, { performance })

test('continuous hand tracking trims after one motion burst or between two', () => {
  const { stationarySignInterval } = load('services/dataset/videoDiagnostics')
  const entry = [...Array(12).fill(.5), .53, .53, .56, .59]
  const hold = Array(9).fill(.59)
  const exit = [.56, .53, .5, ...Array(12).fill(.5)]
  const framesFor = heights => heights.map((y, i) => {
    const frame = sample(i * 1000 / 30)
    frame.raw.leftHand.forEach(point => { point.y = y })
    return frame
  })
  const one = framesFor([...entry, ...hold])
  const oneInterval = stationarySignInterval(one, one.length / 30)
  assert.equal(oneInterval.start, one[16].timestamp / 1000)
  assert.equal(oneInterval.end, one.length / 30)

  const two = framesFor([...entry, ...hold, ...exit])
  const twoInterval = stationarySignInterval(two, two.length / 30)
  assert.equal(twoInterval.start, two[16].timestamp / 1000)
  assert.equal(twoInterval.end, two[25].timestamp / 1000)
  assert.equal(two.filter(frame => frame.timestamp / 1000 >= twoInterval.start && frame.timestamp / 1000 < twoInterval.end).length, 9)
})

test('stationary trim joins short lulls in the entry motion and handles tracking at clip edges', () => {
  const { stationarySignInterval } = load('services/dataset/videoDiagnostics')
  const framesFor = heights => heights.map((y, i) => {
    const frame = sample(i * 40)
    frame.raw.leftHand = y === null ? null : frame.raw.leftHand.map(point => ({ ...point, y }))
    return frame
  })
  // 160 ms between moving observations used to split one entry into two bursts.
  const entry = [.5, .53, .53, .53, .53, .56, .59]
  const hold = Array(22).fill(.59)
  for (const lead of [Array(12).fill(.5), Array(8).fill(null)]) {
    const frames = framesFor([...lead, ...entry, ...hold])
    const duration = frames.length * .04
    const interval = stationarySignInterval(frames, duration)
    assert.equal(interval.start, frames[lead.length + entry.length].timestamp / 1000)
    assert.equal(interval.end, duration)
  }

  const frames = framesFor([...Array(16).fill(null), ...entry, ...hold, .55, .51, ...Array(10).fill(null)])
  const interval = stationarySignInterval(frames, frames.length * .04)
  assert.equal(interval.start, frames[16 + entry.length].timestamp / 1000)
  assert.equal(interval.end, frames[16 + entry.length + hold.length].timestamp / 1000)

  // A single same-hand detection near the edge precedes the sustained track.
  frames[14].raw.leftHand = sample().raw.leftHand.map(point => ({ ...point, x: .01 }))
  const withEdgeDetection = stationarySignInterval(frames, frames.length * .04)
  assert.equal(withEdgeDetection.start, interval.start)
  assert.equal(withEdgeDetection.end, interval.end)
})

function processedFixture() {
  const frames = Array.from({ length: 90 }, (_, i) => ({ ...sample(i * 1000 / 30),
    sourceTimestampMs: 500 + i * 1000 / 30, sourceDurationMs: 1000 / 30 }))
  return { frames, start: .5, end: 3.5, duration: 4, width: 640, height: 480, inputWidth: 640, inputHeight: 480, maxDimension: 640,
    quality: assessVideoQuality(frames), sampling: { method: 'decoded-source-frames-v1', requestedFps: 30, effectiveTargetFps: 30,
      sourceAverageFps: 30, sourceMedianFps: 30, variableFrameRate: false, sourceTimeOriginSeconds: .123,
      achievedFps: 30, decodedFrames: 100, selectedFrames: 90, skippedForTarget: 8, duplicateTimestamps: 2, processingMs: 3000, processingFps: 30 } }
}

test('cached trim keeps overlap annotations aligned to the same source frames', () => {
  const source = processedFixture()
  source.frames = source.frames.map(frame => ({ ...frame, handAssignment: { contact: 'overlap' } }))
  const result = trimProcessedVideo(source, { start: 1, end: 2 }, new AbortController().signal)
  assert.ok(result.frames.length > 0)
  assert.ok(result.frames.every(frame => Math.abs(frame.sourceTimestampMs - 1000 - frame.timestamp) < .001))
  assert.ok(result.frames.every(frame => frame.handAssignment.contact === 'overlap'))
})

test('manual cached trim snaps to source observations and preserves the recording endpoint', () => {
  const source = processedFixture()
  const interval = snapCachedInterval(source, .539, 3.499)
  assert.ok(Math.abs(interval.start - source.frames[1].sourceTimestampMs / 1000) < .000001)
  assert.equal(interval.end, source.end)
  assert.equal(snapCachedInterval(source, .4, 2), null)
  assert.equal(snapCachedInterval(source, .501, .502), null)
})

test('cached trim keeps fractional source boundaries, original observations and honest sampling metadata', () => {
  const source = processedFixture(), before = JSON.stringify(source)
  const result = trimProcessedVideo(source, { start: 1.013, end: 2.501 }, new AbortController().signal)
  const expected = source.frames.filter(f => f.sourceTimestampMs >= 1013 && f.sourceTimestampMs < 2501)
  assert.equal(result.frames.length, expected.length)
  result.frames.forEach((f, i) => {
    assert.equal(f.sourceTimestampMs, expected[i].sourceTimestampMs)
    assert.equal(f.sourceDurationMs, expected[i].sourceDurationMs)
    assert.ok(Math.abs(f.timestamp - (f.sourceTimestampMs - 1013)) < .00001)
    assert.equal(f.raw.timestamp, f.timestamp)
    assert.equal(JSON.stringify(f.raw.leftHand), JSON.stringify(expected[i].raw.leftHand))
  })
  assert.equal(JSON.stringify(source), before, 'full recording must stay unchanged for restoration')
  assert.equal(result.start, 1.013); assert.equal(result.end, 2.501)
  assert.equal(result.sampling.selectedFrames, expected.length)
  assert.equal(result.sampling.decodedFrames, result.sampling.selectedFrames + result.sampling.skippedForTarget + result.sampling.duplicateTimestamps)
  assert.equal(result.sampling.sourceTimeOriginSeconds, .123)
  assert.ok(result.sampling.processingMs >= 3000, 'do not report cached selection as the entire processing cost')
  assert.equal(result.sampling.reusedFrom.selectedFrames, 90)
  assert.equal(JSON.stringify(result.quality), JSON.stringify(assessVideoQuality(result.frames, 'either', { endMs: 1488, fps: 30 })))
})

test('cached trim preserves irregular cadence and missing-hand gaps, with exclusive endpoints', () => {
  const source = processedFixture()
  source.frames = [0, 30, 85, 150, 410, 780, 1000, 1100].map(t => ({ ...sample(t), sourceTimestampMs: 500 + t, sourceDurationMs: 30 }))
  source.frames[4].raw.leftHand = null
  const result = trimProcessedVideo(source, { start: .585, end: 1.5 }, new AbortController().signal)
  assert.deepEqual(Array.from(result.frames, f => f.sourceTimestampMs), [585, 650, 910, 1280])
  assert.equal(result.frames[2].raw.leftHand, null)
  assert.equal(result.frames[0].timestamp, 0)
  assert.equal(result.frames[0].raw.timestamp, 0)
  assert.ok(Math.abs(result.sampling.achievedFps - 3000 / 695) < .00001)
})

test('cached trim recalculates context quality and rejects invalid windows, intervals and cancellation', () => {
  const source = processedFixture(), signal = new AbortController().signal
  const qualityWindow = { protocol: 'gesture-context-v1', basis: 'automatic-hand-activity', startMs: 100, endMs: 900 }
  const result = trimProcessedVideo(source, { start: 1, end: 2 }, signal, qualityWindow)
  assert.equal(result.quality.gesture.startMs, 100)
  assert.equal(result.qualityWindow, qualityWindow)
  const short = trimProcessedVideo(source, { start: 1, end: 1.1 }, signal)
  assert.equal(short.quality.result, 'Retake')
  for (const interval of [{ start: .4, end: 1 }, { start: 1, end: 3.6 }, { start: 2, end: 1 }, { start: NaN, end: 2 }])
    assert.throws(() => trimProcessedVideo(source, interval, signal), /valid interval/)
  assert.throws(() => trimProcessedVideo(source, { start: 1, end: 2 }, signal, { ...qualityWindow, endMs: 2000 }), /Invalid gesture/)
  const controller = new AbortController(); controller.abort()
  assert.throws(() => trimProcessedVideo(source, { start: 1, end: 2 }, controller.signal), /abort/i)
})
test('coverage distinguishes missing hands from rest and allows a single hand', () => {
  const frames = Array.from({ length: 20 }, (_, i) => sample(i * 50))
  for (const i of [0, 1, 18, 19]) frames[i].raw.leftHand = null
  const quality = assessVideoQuality(frames)
  assert.equal(quality.coverage.leftHandFrames, 16)
  assert.equal(quality.coverage.rightHandFrames, 0)
  assert.equal(quality.coverage.noHandsFrames, 4)
  assert.equal(JSON.stringify(quality.coverage.noHandIntervalsMs), JSON.stringify([{ start: 0, end: 100 }, { start: 900, end: 1000 }]))
  const selected = frames.slice(2, 18).map(frame => ({ ...frame, timestamp: frame.timestamp - 100 }))
  assert.equal(assessVideoQuality(selected).result, 'Pass')
})
test('preview follows source and stored timestamps without filling tracking gaps', () => {
  const { previewFrame } = load('services/dataset/videoPreview')
  const frames = [sample(0), sample(50), sample(500)]
  assert.equal(previewFrame(frames, 1.05, 1, 2), frames[1])
  assert.equal(previewFrame(frames, 1.3, 1, 2), null)
  assert.equal(previewFrame(frames, .99, 1, 2), null)
  assert.equal(previewFrame(frames, 2, 1, 2), null)
})
test('preview draws finger connections only for detected hands', () => {
  const { drawVideoLandmarks } = load('services/dataset/videoPreview')
  let lines = 0, points = 0
  const ctx = { beginPath() {}, moveTo() {}, lineTo() { lines++ }, stroke() {}, arc() { points++ }, fill() {} }
  const raw = sample().raw; raw.pose = null
  raw.leftHand.forEach(point => { point.visibility = 0 })
  drawVideoLandmarks(ctx, raw, 640, 360)
  assert.equal(lines, 21); assert.equal(points, 21)
  raw.leftHand = null; lines = 0; points = 0
  drawVideoLandmarks(ctx, raw, 640, 360)
  assert.equal(lines, 0); assert.equal(points, 0)
})
test('one-handed stationary signs pass technical checks without a classifier', () => {
  const quality = assessVideoQuality(Array.from({ length: 21 }, (_, i) => sample(i * 50)))
  assert.equal(quality.result, 'Pass'); assert.equal(quality.usableFrames, 21)
})
test('insufficient data is Retake; gaps, weak shoulders, and clipping require Review', () => {
  assert.equal(assessVideoQuality([]).result, 'Retake')
  assert.equal(assessVideoQuality([sample()]).result, 'Retake')
  const frames = Array.from({ length: 40 }, (_, i) => sample(i * 50))
  for (let i = 10; i < 20; i++) frames[i].raw.leftHand = null
  let quality = assessVideoQuality(frames)
  assert.equal(quality.result, 'Review'); assert.equal(quality.longestGapMs, 500)
  const clipped = Array.from({ length: 20 }, (_, i) => sample(i * 50))
  clipped[5].raw.leftHand[0].x = .99
  assert.equal(assessVideoQuality(clipped).result, 'Review')
  for (const frame of clipped) frame.raw.pose.leftShoulder.visibility = .1
  assert.equal(assessVideoQuality(clipped).result, 'Retake')
})
test('internal loss of one hand is flagged even while the other remains visible', () => {
  const frames = Array.from({ length: 40 }, (_, i) => sample(i * 50))
  for (const frame of frames) frame.raw.rightHand = sample().raw.leftHand
  for (let i = 10; i < 20; i++) frames[i].raw.leftHand = null
  assert.equal(assessVideoQuality(frames).result, 'Review')
})
test('saved uploads retain metadata through JSON and ZIP exports and reject duplicate source files', async () => {
  const storage = load('services/dataset/datasetStorage', {}, { indexedDB: new (require('fake-indexeddb').IDBFactory)(), localStorage: { getItem: () => null } })
  const seq = { id: 'import-1', label: 'HELLO', createdAt: new Date().toISOString(), durationMs: 1000,
    frames: Array.from({ length: 21 }, (_, i) => sample(i * 50)),
    videoImport: { kind: 'video-upload', participantId: 'P1', fingerprint: 'abc', filename: 'phone.mov', trimStartMs: 500, trimEndMs: 1550,
      processingVersion: 'test', quality: { result: 'Pass' } } }
  await storage.saveSequence(seq)
  await assert.rejects(() => storage.saveSequence({ ...seq, id: 'different', label: 'NO' }), /already been saved/)
  const exporter = load('services/dataset/datasetExport')
  const exported = exporter.buildDatasetExport((await storage.getSequences()))
  assert.equal(exported.sequences[0].videoImport.participantId, 'P1')
  assert.equal(exported.sequences[0].videoImport.trimStartMs, 500)
  assert.equal(exported.sequences[0].frames[0].features.length, 164)
  const zip = await exporter.buildPerSampleZipExport((await storage.getSequences()))
  const archive = await require('jszip').loadAsync(await zip.blob.arrayBuffer())
  const entry = Object.values(archive.files)[0]
  assert.equal(JSON.parse(await entry.async('string')).sequences[0].videoImport.fingerprint, 'abc')
})
function processorFixture(sourceFps = 60, origin = 0, medianFps = sourceFps) {
  let closed = 0, revoked = 0
  const timestamps = [], seeks = []
  const model = { detectForVideo: (_, t) => {
    timestamps.push(t)
    return { landmarks: [sample().raw.leftHand], handedness: [[{ categoryName: 'Left', score: .99 }]] }
  }, close: () => { closed++ } }
  const processor = load('services/dataset/videoImport', {
    '@mediapipe/tasks-vision': { FilesetResolver: { forVisionTasks: async () => ({}) } },
    '../landmarks/visionRuntime': { WASM_BASE_URL: '', createHandLandmarker: async () => model,
      createPoseLandmarker: async () => model, buildFrameSample: timestamp => ({ ...sample(timestamp).raw, leftHand: null }) },
    './sourceVideo': { openSourceVideo: async () => ({ duration: 2 + origin, width: 1080, height: 1920, origin,
      metrics: { medianFrameRate: medianFps, averageFrameRate: sourceFps, underlyingFrameRate: sourceFps },
      canvases: async function* (start, end) {
        for (let i = Math.max(0, Math.ceil((start - origin) * sourceFps - 1e-8)); origin + i / sourceFps < end - 1e-8; i++) {
          seeks.push(origin + i / sourceFps)
          yield { timestamp: origin + i / sourceFps, duration: 1 / sourceFps, canvas: { width: 360, height: 640 } }
        }
      }, dispose: () => revoked++,
    }) },
  }, { performance })
  return { ...processor, timestamps, seeks, closed: () => closed, revoked: () => revoked }
}
test('review import swaps hand slots before quality checks and preserves them through cached trims', async () => {
  const fixture = processorFixture()
  const signal = new AbortController().signal
  const result = await fixture.processVideo({}, signal, () => {}, { start: .5, end: 1.5 }, { swapHandSides: true })
  assert.ok(result.frames.every(frame => frame.raw.leftHand === null && frame.raw.rightHand?.length === 21))
  assert.equal(result.quality.coverage.rightHandFrames, result.frames.length)
  const trimmed = trimProcessedVideo(result, { start: .6, end: 1.4 }, signal)
  assert.equal(trimmed.quality.coverage.rightHandFrames, trimmed.frames.length)
  assert.equal(trimmed.quality.coverage.leftHandFrames, 0)
})

test('trimmed processing uses source times, relative sample timestamps, and displayed portrait dimensions', async () => {
  const fixture = processorFixture()
  const result = await fixture.processVideo({}, new AbortController().signal, () => {}, { start: .5, end: 1.5 }, { targetFps: 20 })
  assert.equal(result.frames.length, 20)
  assert.ok(Math.abs(result.frames[0].timestamp) < .001)
  assert.ok(Math.abs(result.frames[19].timestamp - 950) < .001)
  assert.equal(fixture.seeks[0], .5)
  assert.equal(result.width, 1080); assert.equal(result.height, 1920)
  assert.equal(fixture.closed(), 2); assert.equal(fixture.revoked(), 1)
})
test('cancellation releases both tracking models and the source decoder', async () => {
  const fixture = processorFixture(), controller = new AbortController()
  await assert.rejects(fixture.processVideo({}, controller.signal, () => controller.abort()), { name: 'AbortError' })
  assert.equal(fixture.closed(), 2); assert.equal(fixture.revoked(), 1)
})
test('fractional trim endpoints stay exclusive despite floating-point rounding', async () => {
  const fixture = processorFixture()
  const result = await fixture.processVideo({}, new AbortController().signal, () => {}, { start: .1, end: .8 }, { targetFps: 20 })
  assert.equal(result.frames.length, 14)
  assert.ok(Math.abs(result.frames.at(-1).timestamp - 650) < .001)
  assert.ok(fixture.seeks.every(time => time < .8))
})
test('invalid intervals fail before tracking starts and release the source decoder', async () => {
  const fixture = processorFixture()
  await assert.rejects(fixture.processVideo({}, new AbortController().signal, () => {}, { start: 1, end: .5 }), /valid interval/)
  assert.equal(fixture.closed(), 0); assert.equal(fixture.revoked(), 1)
})

test('60 target FPS on a 30 FPS source retains real source rate without invented frames', async () => {
  const fixture = processorFixture(30)
  const result = await fixture.processVideo({}, new AbortController().signal, () => {}, { start: 0, end: 1 }, { targetFps: 60 })
  assert.equal(result.frames.length, 30)
  assert.ok(Math.abs(result.sampling.achievedFps - 30) < .001)
  assert.equal(result.sampling.requestedFps, 60)
  assert.equal(new Set(result.frames.map(frame => frame.sourceTimestampMs)).size, 30)
})

test('default 30 FPS on a 60 FPS source selects 30 distinct observations', async () => {
  const fixture = processorFixture()
  const result = await fixture.processVideo({}, new AbortController().signal, () => {}, { start: 0, end: 1 })
  assert.equal(result.frames.length, 30)
  assert.equal(result.sampling.decodedFrames, 60)
  assert.equal(result.sampling.skippedForTarget, 30)
  assert.ok(Math.abs(result.sampling.achievedFps - 30) < .001)
})

test('non-zero phone PTS stays aligned with the native video timeline', async () => {
  const fixture = processorFixture(30, .0899)
  const result = await fixture.processVideo({}, new AbortController().signal, () => {}, { start: 0, end: 1 })
  assert.ok(Math.abs(result.frames[0].timestamp - 89.9) < .001)
  assert.ok(Math.abs(result.frames[0].sourceTimestampMs - 89.9) < .001)
  assert.equal(result.sampling.sourceTimeOriginSeconds, .0899)
})

test('trim quality uses the exact millisecond interval persisted in metadata', async () => {
  const fixture = processorFixture()
  const result = await fixture.processVideo({}, new AbortController().signal, () => {}, { start: .2, end: 1.55 })
  const { assessVideoQuality } = load('services/dataset/videoQuality')
  assert.deepEqual(JSON.parse(JSON.stringify(result.quality)), JSON.parse(JSON.stringify(assessVideoQuality(result.frames, 'either',
    { endMs: result.end * 1000 - result.start * 1000, fps: result.sampling.effectiveTargetFps }))))
})

test('near-target camera jitter retains distinct source observations', () => {
  const { sourceFrameSelector } = load('services/dataset/frameTiming')
  const selector = sourceFrameSelector(30, 0, 1, true)
  const timestamps = [0, .034, .065, .101, .132, .167]
  assert.equal(timestamps.filter(timestamp => selector.accept(timestamp)).length, timestamps.length)
  assert.equal(selector.accept(.167), false)
  assert.equal(selector.stats().duplicateTimestamps, 1)
  assert.equal(selector.stats().skippedForTarget, 0)
})

test('low-average variable-rate camera preserves frames despite a faster median cadence', async () => {
  const fixture = processorFixture(25, 0, 60)
  const result = await fixture.processVideo({}, new AbortController().signal, () => {}, { start: 0, end: 1 })
  assert.equal(result.frames.length, 25)
  assert.equal(result.sampling.skippedForTarget, 0)
})

test('context margins stay saved but do not count as gesture tracking loss', () => {
  const frames = Array.from({ length: 30 }, (_, i) => sample(i * 50))
  frames.forEach((frame, i) => { if (i < 5 || i >= 25) frame.raw.leftHand = null })
  const timing = { endMs: 1500, fps: 20 }
  const window = { protocol: 'gesture-context-v1', basis: 'automatic-hand-activity', startMs: 250, endMs: 1250 }
  const before = JSON.stringify(frames)
  const quality = assessVideoQuality(frames, 'either', timing, window)
  assert.equal(assessVideoQuality(frames, 'either', timing).result, 'Review')
  assert.equal(quality.result, 'Pass')
  assert.equal(quality.totalFrames, 30)
  assert.equal(quality.gesture.totalFrames, 20)
  assert.equal(quality.context.noHandFrames, 10)
  assert.equal(JSON.stringify(frames), before)
  assert.equal(assessVideoQuality(frames, 'both', timing, window).result, 'Review')
})

test('internal gesture loss and context clipping remain warnings; inadequate gesture data remains Retake', () => {
  const timing = { endMs: 1500, fps: 20 }
  const window = { protocol: 'gesture-context-v1', basis: 'automatic-hand-activity', startMs: 250, endMs: 1250 }
  const frames = Array.from({ length: 30 }, (_, i) => sample(i * 50))
  for (let i = 10; i < 16; i++) frames[i].raw.leftHand = null
  let quality = assessVideoQuality(frames, 'either', timing, window)
  assert.equal(quality.result, 'Review')
  assert.ok(quality.gesture.longestGapMs >= 300)
  frames[0].raw.leftHand[0].x = .99
  quality = assessVideoQuality(frames, 'either', timing, window)
  assert.match(quality.findings.join(' '), /image edge/)
  for (let i = 5; i < 25; i++) frames[i].raw.leftHand = null
  assert.equal(assessVideoQuality(frames, 'either', timing, window).result, 'Retake')
  assert.throws(() => assessVideoQuality(frames, 'either', timing, { ...window, startMs: 500 }), /boundaries/)
})
