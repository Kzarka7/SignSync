// Live baseline reports ("2026-12-17 Live Function Improvement Plan", A1 and C2): scoring of a labelled replay set
// and the camera frame-rate report.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { scoreItem, summarize, confusions, readSet, exactSentences } = require('../scripts/replaySet.cjs')
const { measure } = require('../scripts/reportCameraPerformance.cjs')
const exportFiles = require('../scripts/cameraExportFiles.cjs')

test('session FPS counts stalls across ten-minute boundaries and retains the final partial block', () => {
  const frames = [0, 300000, 600000, 1100000, 1500000].map(ms => ({ timestamp: ms + 12345 }))
  const blocks = measure({ frames }).sessionBlocks
  assert.deepEqual(blocks.map(b => [b.durationS, b.intervals]), [[600, 2], [600, 1], [300, 1]])
  assert.deepEqual(measure({ frames: frames.slice(0, 3) }).sessionBlocks, [])
})

test('camera reports discover desk, outdoor and deployment takes alongside legacy diagnostics', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'camera-report-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const names = ['A1-P1-R4.json', 'A1-P1-R4&R5.json', 'C1-home-battery.json', 'C1-outside-battery.json', 'C4-main.json',
    'C5-plugged.json', 'C6-throttled.json', 'C8-exit.json', 'C9-gpu-1.json', 'signsync-camera-diagnostics-live-a.json']
  for (const name of [...names, 'a2.json', 'history.json']) fs.writeFileSync(path.join(dir, name), '{}')
  assert.deepEqual(exportFiles([dir]).map(file => path.basename(file)), names.sort())
  assert.deepEqual(exportFiles([path.join(dir, 'history.json')]), [path.join(dir, 'history.json')])
})

const item = (expect, extra = {}) => ({ file: 'run.json', signer: 'P1', style: 'paused', expect: expect.split('|').map(s => s.trim().split(/\s+/)), text: null, ...extra })
const utterance = (signs, endMs, lastSignMs, sentence = '', reason = 'pause') => ({ confirmed: signs.split(' '), endMs, lastSignMs, sentence, reason })

test('a replay set item counts correct, wrong, missed and extra signs and exact sentences', () => {
  const score = scoreItem(item('IX-2 SAD WHY | IX-1 GOOD'), ['IX-2', 'SCHOOL', 'WHY', 'IX-1', 'GOOD', 'OK'],
    [utterance('IX-2 SCHOOL WHY', 3000, 2000), utterance('IX-1 GOOD OK', 7000, 6200)])
  assert.equal(score.signs.correct, 4)
  assert.deepEqual(score.signs.wrong, ['SAD→SCHOOL'])
  assert.deepEqual(score.signs.extra, ['OK'])
  assert.deepEqual(score.signs.missed, [])
  assert.equal(score.sentences.exact, 0)
  assert.deepEqual(score.delays, [1000, 800])

  const right = scoreItem(item('IX-2 SAD WHY | IX-1 GOOD'), ['IX-2', 'SAD', 'WHY', 'IX-1', 'GOOD'],
    [utterance('IX-2 SAD WHY', 3000, 2000), utterance('IX-1 GOOD', 7000, 6500, '', 'ended')])
  assert.equal(right.sentences.exact, 2)
  assert.deepEqual(right.delays, [1000], 'a sentence closed by stopping recognition has no end delay')
})

test('sentences split or merged by the end detector are not exact matches', () => {
  const merged = scoreItem(item('IX-2 SAD | WHY'), ['IX-2', 'SAD', 'WHY'], [utterance('IX-2 SAD WHY', 1, 0)])
  assert.equal(merged.signs.correct, 3)
  assert.equal(merged.sentences.exact, 0)
  const split = scoreItem(item('IX-2 SAD WHY'), ['IX-2', 'SAD', 'WHY'], [utterance('IX-2', 1, 0), utterance('SAD WHY', 1, 0)])
  assert.equal(split.sentences.exact, 0)
  assert.equal(exactSentences([['A'], ['B'], ['C']], [['A'], ['C']], (a, b) => a[0] === b[0]), 2)
})

test('expected English text is compared without case and punctuation', () => {
  const score = scoreItem(item('IX-2 SAD WHY', { text: ['Why are you sad?'] }), ['IX-2', 'SAD', 'WHY'], [utterance('IX-2 SAD WHY', 1, 0, 'why are you sad')])
  assert.equal(score.sentences.exactText, 1)
})

test('the summary gives accuracy, error rate, exact match and the median end delay; confusions are ranked', () => {
  const a = { item: item('A B C'), score: scoreItem(item('A B C'), ['A', 'X', 'C'], [utterance('A X C', 1500, 1000)]) }
  const b = { item: { ...item('A B'), file: 'two.json' }, score: scoreItem(item('A B'), ['A', 'X'], [utterance('A X', 2600, 2000)]) }
  const s = summarize([a, b])
  assert.equal(s.intendedSigns, 5)
  assert.equal(s.signAccuracy, 0.6)
  assert.equal(s.signErrorRate, 0.4)
  assert.equal(s.sentenceExactMatch, 0)
  assert.equal(s.endDelayMs.median, 600)
  assert.deepEqual(confusions([a, b])[0], { pair: 'B→X', count: 2, files: ['run.json', 'two.json'] })
})

test('a set file names each export once and checks its sentences', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-set-'))
  fs.writeFileSync(path.join(dir, 'signsync-camera-diagnostics-2026-12-15T02-19-45-526Z.json'), '{}')
  fs.writeFileSync(path.join(dir, 'set.json'), JSON.stringify({ folder: '.', items: [{ file: '02-19-45', expect: 'IX-2 SAD WHY | IX-2 SAD WHY', style: 'fluent' }] }))
  const [entry] = readSet(path.join(dir, 'set.json'))
  assert.deepEqual(entry.expect, [['IX-2', 'SAD', 'WHY'], ['IX-2', 'SAD', 'WHY']])
  assert.equal(entry.style, 'fluent')
  fs.writeFileSync(path.join(dir, 'bad.json'), JSON.stringify({ items: [{ file: 'nothing', expect: 'A' }] }))
  assert.throws(() => readSet(path.join(dir, 'bad.json')), /matches 0 exports/)
  fs.writeFileSync(path.join(dir, 'text.json'), JSON.stringify({ items: [{ file: '02-19', expect: 'A | B', text: 'One.' }] }))
  assert.throws(() => readSet(path.join(dir, 'text.json')), /2 sentences/)
})

test('the camera report measures fps by hands and while signing from the frames', () => {
  const featureOrder = ['leftHand.present', 'rightHand.present']
  // 0 hands at 50 ms per frame, then 2 hands at 100 ms per frame (frames timed by the gap before them).
  const frames = [0, 50, 100, 150, 250, 350, 450].map((timestamp, i) => ({ timestamp, valid: true, features: i < 4 ? [0, 0] : [1, 1] }))
  const data = { featureOrder, frames,
    segmentationEvents: [{ segmentId: 1, type: 'start', timestampMs: 250 }, { segmentId: 1, type: 'complete', timestampMs: 450 }],
    cameraPerformance: { processedFps: 13.3, averageMs: { handMs: 30, poseMs: 5.5 }, poseStride: 4, maxProcessingMs: 120,
      capture: { width: 1280, height: 720, configuredFps: 30 }, detectionInput: { width: 640, height: 360, mode: 'reduced' } } }
  const m = measure(data)
  assert.deepEqual(m.fpsByHands, [20, null, 10])
  assert.deepEqual(m.framesByHands, [4, 0, 3])
  assert.equal(m.fpsSigning, 10)
  assert.equal(m.fpsRest, 20)
  assert.equal(m.posePerRunMs, 22)
  assert.equal(m.slowestProcessingMs, 120)
  assert.deepEqual(m.longestGaps[0], { atMs: 250, gapMs: 100 })
  assert.equal(m.battery, null)
  assert.equal(m.capture, '1280×720 at 30 fps')
})
