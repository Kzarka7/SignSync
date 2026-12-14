const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

// When a signed utterance ends (src/services/nlp/utteranceEnd.ts).

const { createUtteranceEndDetector, UTTERANCE_END_SETTINGS: S } = load('src/services/nlp/utteranceEnd.ts')
const { parseState } = load('src/services/nlp/signsToText.ts')

function fakeClock() {
  let now = 0, id = 0
  const timers = new Map()
  return {
    timers: {
      setTimeout: (callback, ms) => { timers.set(++id, { at: now + ms, callback }); return id },
      clearTimeout: handle => timers.delete(handle),
    },
    advance(ms) {
      const end = now + ms
      for (;;) {
        const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (!next) break
        timers.delete(next[0]); now = next[1].at; next[1].callback()
      }
      now = end
    },
  }
}

function setup() {
  const clock = fakeClock(), ends = []
  let labels = []
  const detector = createUtteranceEndDetector({ onEnd: reason => ends.push(reason), classify: () => parseState(labels), timers: clock.timers })
  const sign = text => { for (const label of text.split(' ')) { labels.push(label); detector.signAdded() } }
  const reset = () => { labels = [] }
  return { clock, ends, detector, sign, reset }
}

test('an unfinished sentence waits longer than a finished one', () => {
  const t = setup()
  t.sign('IX-1 WANT')
  t.clock.advance(1500)
  assert.deepEqual(t.ends, [], 'IX-1 WANT ... is still being signed')
  t.sign('WATER')
  t.clock.advance(S.pauseCompleteMs - 1)
  assert.deepEqual(t.ends, [])
  t.clock.advance(1)
  assert.deepEqual(t.ends, ['pause'])
})

test('an unfinished sentence still ends after its own pause', () => {
  const t = setup()
  t.sign('IX-1 WANT')
  t.clock.advance(S.pauseIncompleteMs)
  assert.deepEqual(t.ends, ['pause'])
})

test('a closing sign ends sooner; hands down ends a finished sentence', () => {
  const t = setup()
  t.sign('THANK_YOU')
  t.clock.advance(S.pauseTerminalMs)
  assert.deepEqual(t.ends, ['pause'])

  const h = setup()
  h.sign('IX-1 TIRED')
  h.detector.setHandsDown(true)
  h.clock.advance(S.handsDownMs)
  assert.deepEqual(h.ends, ['hands-down'])
})

test('hands down does not cut an unfinished sentence, and raising them again cancels it', () => {
  const t = setup()
  t.sign('IX-1 WANT')
  t.detector.setHandsDown(true)
  t.clock.advance(S.handsDownMs + 100)
  assert.deepEqual(t.ends, [])

  const h = setup()
  h.sign('IX-1 TIRED')
  h.detector.setHandsDown(true)
  h.clock.advance(S.handsDownMs - 100)
  h.detector.setHandsDown(false)
  h.clock.advance(300)
  assert.deepEqual(h.ends, [])
})

test('end() ends at once, only when there are signs; max signs ends a long run', () => {
  const t = setup()
  t.detector.end()
  assert.deepEqual(t.ends, [], 'nothing to end')
  t.sign('IX-1')
  t.detector.end()
  assert.deepEqual(t.ends, ['ended'])
  t.clock.advance(5000)
  assert.deepEqual(t.ends, ['ended'], 'no timer left behind')

  const m = setup()
  m.sign(Array(S.maxSigns).fill('GOOD').join(' '))
  assert.deepEqual(m.ends, ['max-signs'])
})

test('the pause waits while a sign is being made, and counts from when it ends', () => {
  const t = setup()
  t.sign('IX-1')
  t.detector.setSigning(true) // the next sign starts
  t.clock.advance(S.pauseIncompleteMs + 500)
  assert.deepEqual(t.ends, [], 'no end while a sign is in progress (camera runs: ~2.2 s between confirmations)')
  t.sign('TIRED')
  t.detector.setSigning(false)
  t.clock.advance(S.pauseCompleteMs - 1)
  assert.deepEqual(t.ends, [])
  t.clock.advance(1)
  assert.deepEqual(t.ends, ['pause'])

  const stuck = setup()
  stuck.sign('IX-1')
  stuck.detector.setSigning(true)
  stuck.clock.advance(S.maxSigningHoldMs)
  assert.deepEqual(stuck.ends, ['pause'], 'a segment that never closes still ends the utterance')
})
