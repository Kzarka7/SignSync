const { test } = require('node:test')
const assert = require('node:assert/strict')
const { analyzeExport, summarize } = require('../scripts/reportSignDelay.cjs')

const row = (segmentId, decisionMs, label, emit = false) => ({ segmentId, decisionMs, emit, prediction: { label } })

test('each word is split into movement, confirmation and pipeline parts, and checked against the segment end', () => {
  const data = {
    segmentationEvents: [
      { segmentId: 1, type: 'start', timestampMs: 1000 }, { segmentId: 1, type: 'complete', timestampMs: 2000 },
      { segmentId: 2, type: 'start', timestampMs: 3000 }, { segmentId: 2, type: 'discard', timestampMs: 3500 },
    ],
    rows: [row(1, 1200, 'GOOD'), row(1, 1350, 'BAD'), row(1, 1400, 'GOOD'), row(1, 1550, 'GOOD', true),
      row(2, 3300, 'SICK'), row(2, 3450, 'SICK', true)],
    transcript: [{ label: 'GOOD', decisionMs: 1600 }, { label: 'SICK', decisionMs: 3600 }, { label: 'HELLO', decisionMs: 4000 }],
  }
  const { words } = analyzeExport(data)
  assert.deepEqual(words[0], { label: 'GOOD', at: 1600, matched: true, movementToWord: 600, firstSeenToWord: 400, windowToWord: 50, wordToSegmentEnd: 400, endToWord: 0 })
  assert.equal(words[1].wordToSegmentEnd, -100, 'a word after the movement ended has a negative value')
  assert.equal(words[1].endToWord, 100, 'and waited that long after the sign')
  assert.deepEqual(words[2], { label: 'HELLO', at: 4000, matched: false })
  const summary = summarize(words)
  assert.equal(summary.matched, 2)
  assert.equal(summary.beforeSegmentEnd, 1)
  assert.equal(summary.parts.windowToWord.median, 150)
})
