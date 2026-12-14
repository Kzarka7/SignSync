const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')
const { hookHarness } = require('./helpers/hookHarness.cjs')

// Live's sign -> sentence hook (src/hooks/useSignedUtterance.ts): signs collect
// into one utterance, are read in context, and end as one sentence.

const plain = value => JSON.parse(JSON.stringify(value))

function setup({ language = 'en', autoSpeak = true, context = {} } = {}) {
  const spoken = [], finals = []
  const settings = { getSpeechOutputSettings: () => ({ language, autoSpeak }) }
  const harness = hookHarness('src/hooks/useSignedUtterance.ts', 'useSignedUtterance', name => {
    if (name.endsWith('/speechOutputSettings')) return settings
    // Everything else is the real module (decoder, grammar, end detector).
    return load(path.resolve('src/hooks', name + '.ts'), { setTimeout: () => 0, clearTimeout() {} })
  }, () => [{ speak: text => spoken.push(text), onFinal: final => finals.push(final), context: () => context }])
  let n = 0
  const add = (hook, label, score = .9, alternatives) => hook.add({ requestId: `r${++n}`, label, score, decisionMs: n * 700, alternatives })
  return { harness, spoken, finals, add }
}

test('signs build one utterance, read in context, and end as one sentence', () => {
  const t = setup()
  let hook = t.harness.render()
  t.add(hook, 'NUMBER')
  hook = t.harness.render()
  assert.deepEqual(plain(hook.utterance), { glosses: ['NUMBER'], sentence: null, source: null })
  t.add(hook, 'V')
  hook = t.harness.render()
  assert.deepEqual(plain(hook.utterance.glosses), ['NUMBER', 'TWO'], 'V is re-read as TWO once NUMBER is before it')
  assert.equal(t.finals.length, 0, 'nothing is sent while signing')
  hook.end()
  hook = t.harness.render()
  assert.equal(t.finals.length, 1)
  const final = plain(t.finals[0])
  assert.equal(final.sentence, 'Number two.')
  assert.equal(final.reason, 'ended')
  assert.deepEqual(final.signs.map(sign => [sign.label, sign.reading, sign.decodedBy]), [['NUMBER', 'NUMBER', 'model'], ['V', 'TWO', 'class']])
  assert.deepEqual(t.spoken, ['Number two.'])
  assert.equal(hook.utterance.sentence, 'Number two.')
  hook.end()
  assert.equal(t.finals.length, 1, 'ending again sends nothing')
})

test('the log keeps English, the voice and caption use the output language', () => {
  const t = setup({ language: 'fil' })
  let hook = t.harness.render()
  t.add(hook, 'THANK_YOU'); t.add(hook, 'WAVE_GREETING')
  hook.end()
  hook = t.harness.render()
  assert.equal(t.finals[0].sentence, 'Thank you. Goodbye.')
  assert.equal(t.finals[0].spoken, 'Salamat. Paalam.')
  assert.deepEqual(t.spoken, ['Salamat. Paalam.'])
  assert.equal(hook.utterance.sentence, 'Salamat. Paalam.')
})

test('a composed sign replaces its part inside the utterance; auto-speak off stays quiet', () => {
  const t = setup({ autoSpeak: false })
  let hook = t.harness.render()
  t.add(hook, 'POSS-1')
  t.add(hook, 'FATHER') // r2
  hook.add({ requestId: 'p', label: 'PARENTS', score: .8, decisionMs: 3000 }, 'r2')
  t.add(hook, 'HAPPY')
  hook.end()
  assert.equal(t.finals[0].sentence, 'My parents are happy.')
  assert.deepEqual(t.spoken, [])
})

test('the greeting context comes from the conversation so far', () => {
  const { decoderContextFrom } = load('src/services/nlp/contextDecoder.ts')
  assert.deepEqual(plain(decoderContextFrom([])), { signerThanked: false, staffFarewell: false })
  const greeted = [{ source: 'sign', text: 'Hello. I am deaf.', glosses: [{ label: 'HELLO' }, { label: 'IX-1' }, { label: 'DEAF' }] },
    { source: 'speech', text: 'Thank you for coming.' }]
  assert.deepEqual(plain(decoderContextFrom(greeted)), { signerThanked: false, staffFarewell: true })
  const thanked = [{ source: 'sign', text: 'Thank you.', glosses: [{ label: 'THANK_YOU' }] }]
  assert.equal(decoderContextFrom(thanked).signerThanked, true)
  assert.equal(decoderContextFrom([{ source: 'sign', text: 'Thank you' }]).signerThanked, true, 'older messages without glosses count too')
  assert.equal(decoderContextFrom([...thanked, { source: 'sign', text: 'I am deaf.', glosses: [{ label: 'IX-1' }, { label: 'DEAF' }] }]).signerThanked,
    false, 'only the previous signed sentence counts')
})
