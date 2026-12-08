const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

const { nextTranscriptEvents, startCursor, replaceOrAppend } = load('src/services/landmarks/transcriptDelivery.ts')
const { appendComposed } = load('src/services/landmarks/composedSigns.ts')
const { createSignUtteranceBuffer } = load('src/services/speech/signUtteranceBuffer.ts')

const entry = (label, requestId, decisionMs) => ({ label, score: 0.9, decisionMs, requestId })
const plain = value => JSON.parse(JSON.stringify(value))

test('new entries are delivered once, in order', () => {
  const transcript = [entry('HELLO', 'r1', 1000)]
  let step = nextTranscriptEvents(transcript, startCursor())
  assert.deepEqual(plain(step.events.map(e => [e.entry.label, e.replaces ?? null])), [['HELLO', null]])
  transcript.push(entry('THANK_YOU', 'r2', 3000), entry('YES', 'r3', 5000))
  step = nextTranscriptEvents(transcript, step.cursor)
  assert.deepEqual(plain(step.events.map(e => e.entry.label)), ['THANK_YOU', 'YES'])
  assert.equal(nextTranscriptEvents(transcript, step.cursor).events.length, 0)
})

test('a composed sign that replaces the last entry is delivered as a replacement (FATHER + MOTHER = PARENTS)', () => {
  const transcript = []
  appendComposed(transcript, entry('FATHER', 'r1', 1000), undefined, 'lab-signs100-motion-e-v1')
  let step = nextTranscriptEvents(transcript, startCursor())
  assert.equal(step.events[0].entry.label, 'FATHER')
  appendComposed(transcript, entry('MOTHER', 'r2', 2500), undefined, 'lab-signs100-motion-e-v1')
  assert.equal(transcript.length, 1) // replaced in place: counting alone would miss it
  step = nextTranscriptEvents(transcript, step.cursor)
  assert.equal(step.events.length, 1)
  assert.equal(step.events[0].entry.label, 'PARENTS')
  assert.equal(step.events[0].replaces, 'r1')
  // A later sign is still delivered normally.
  appendComposed(transcript, entry('HELLO', 'r3', 9000), undefined, 'lab-signs100-motion-e-v1')
  step = nextTranscriptEvents(transcript, step.cursor)
  assert.deepEqual(plain(step.events.map(e => [e.entry.label, e.replaces ?? null])), [['HELLO', null]])
})

test('replaceOrAppend swaps the replaced message in place, or appends', () => {
  const list = [{ id: 'a', text: 'HELLO' }, { id: 'r1', text: 'FATHER' }]
  assert.deepEqual(plain(replaceOrAppend(list, { id: 'r2', text: 'PARENTS' }, 'r1').map(m => m.text)), ['HELLO', 'PARENTS'])
  assert.deepEqual(plain(replaceOrAppend(list, { id: 'r3', text: 'YES' }).map(m => m.text)), ['HELLO', 'FATHER', 'YES'])
  assert.deepEqual(plain(replaceOrAppend(list, { id: 'r3', text: 'YES' }, 'missing').map(m => m.text)), ['HELLO', 'FATHER', 'YES'])
})

test('speech: a composed sign replaces its unspoken first part, else is said on its own', () => {
  const spoken = []
  let pending = null
  const timers = { setTimeout: callback => (pending = callback), clearTimeout: () => { pending = null } }
  const buffer = createSignUtteranceBuffer(labels => spoken.push(labels), { timers })
  buffer.add('IX-1'); buffer.add('FATHER')
  buffer.replace(['FATHER', 'MOTHER'], 'PARENTS')
  pending()
  assert.deepEqual(plain(spoken), [['IX-1', 'PARENTS']])
  buffer.add('HELLO'); pending()
  buffer.replace(['FATHER', 'MOTHER'], 'PARENTS') // FATHER already spoken
  pending()
  assert.deepEqual(plain(spoken.at(-1)), ['PARENTS'])
})
