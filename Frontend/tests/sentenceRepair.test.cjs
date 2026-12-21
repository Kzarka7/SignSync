const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

// Sentence building, owner decisions of 2026-12-15 ("2026-12-15 Continuous Signing and Sentence Plan"):
// Q2 a doubtful sign the sentence cannot use is left out (struck through, Correct puts it back), Q3 pronoun copy,
// Q5 a single sign waits for the rest of a sentence signed with rests, Q6 "Where are you coming from?".
const { decodeSigns, DECODER_SETTINGS } = load('src/services/nlp/contextDecoder.ts')
const { signsToSentenceDetailed } = load('src/services/speech/signSpeech.ts')
const { createUtteranceEndDetector, UTTERANCE_END_SETTINGS: S } = load('src/services/nlp/utteranceEnd.ts')
const { parseState } = load('src/services/nlp/signsToText.ts')
const { applyGlossCorrection } = load('src/services/signCorrections.ts')

const signs = run => run.split(' ').map((s, i) => { const [label, score = '1'] = s.split(':'); return { requestId: 'r' + i, label, score: Number(score), decisionMs: i * 900 } })
const final = (run, language = 'en') => {
  const decoded = decodeSigns(signs(run), {}, { allowDrops: true })
  return { text: signsToSentenceDetailed(decoded.labels, language).text, left: decoded.signs.filter(s => s.decodedBy === 'dropped').map(s => s.label) }
}
const say = (run, language = 'en') => signsToSentenceDetailed(run.split(' '), language).text

test('the owner\'s 12-15 sentences: doubtful signs the sentence cannot use are left out', () => {
  assert.deepEqual(final('IX-2:.977 COME:.968 GO:.999 STUDENT:.869 WHERE:.999'), { text: 'Where are you going?', left: ['COME', 'STUDENT'] })
  assert.deepEqual(final('IX-2:.977 GO:.97 COME:.968 WHERE:.999'), { text: 'Where are you going?', left: ['COME'] })
  assert.deepEqual(final('IX-1 GO STUDENT:.993 SCHOOL'), { text: 'I am going to school.', left: ['STUDENT'] })
  assert.equal(final('IX-2:.977 COME:.968 GO:.999 STUDENT:.869 WHERE:.999', 'fil').text, 'Saan ka pumupunta?')
})

test('nothing is left out when the sentence already works, the signs are sure, or the signer is still signing', () => {
  assert.deepEqual(final('IX-1:.982 NO:.997 GOOD:.947'), { text: 'I am not good.', left: [] })
  assert.deepEqual(final('IX-1 NO LEARN:.999 DONT_KNOW').left, [], 'confident signs stay, even word for word')
  // Letters and numbers are never left out.
  assert.deepEqual(final('J:.9 O:.9 H:.9 N:.9'), { text: 'John.', left: [] })
  // While signing (no allowDrops) every sign is kept.
  const live = decodeSigns(signs('IX-2:.977 COME:.968 GO:.999 STUDENT:.869 WHERE:.999'))
  assert.equal(live.signs.filter(s => s.decodedBy === 'dropped').length, 0)
  assert.deepEqual([...live.labels], ['IX-2', 'COME', 'GO', 'STUDENT', 'WHERE'])
})

test('at most two signs are left out of one sentence, and never all of them', () => {
  assert.equal(DECODER_SETTINGS.maxDrops, 2)
  const three = final('IX-2:.9 COME:.9 GO:.9 STUDENT:.9 TEACHER:.9 WHERE:.9')
  assert.ok(three.left.length <= 2)
  assert.ok(final('COME:.9 GO:.9').text.length > 0)
})

test('WHERE cannot also name the place: no "Where are you going to the student?"', () => {
  assert.notEqual(say('IX-2 GO STUDENT WHERE'), 'Where are you going to the student?')
  assert.equal(say('IX-2 GO WHERE'), 'Where are you going?')
})

test('pronoun copy: the subject\'s pointing sign repeated at the end is the same person (Q3)', () => {
  assert.equal(say('IX-1 DRINK IX-1'), 'I am drinking.')
  assert.equal(say('IX-1 DRINK IX-1', 'fil'), 'Umiinom ako.')
  assert.equal(say('IX-2 SAD IX-2'), 'You are sad.')
  // A different person at the end is still the object.
  assert.equal(say('IX-1 HELP IX-2'), signsToSentenceDetailed(['IX-1', 'HELP', 'IX-2'], 'en').text)
  assert.notEqual(say('IX-1 HELP IX-2'), 'I am helping.')
})

test('WHERE + COME: "Where are you coming from?" / "Saan ka galing?" (Q6, a grammar word only)', () => {
  assert.equal(say('IX-2 COME WHERE'), 'Where are you coming from?')
  assert.equal(say('IX-2 COME WHERE', 'fil'), 'Saan ka galing?')
  // Anything else signed in the question: no "from" added.
  assert.doesNotMatch(say('YESTERDAY IX-2 COME WHERE'), /from/)
  assert.equal(say('IX-2 GO WHERE'), 'Where are you going?')
})

function fakeClock() {
  let now = 0, id = 0
  const timers = new Map()
  return {
    timers: { setTimeout: (callback, ms) => { timers.set(++id, { at: now + ms, callback }); return id }, clearTimeout: handle => timers.delete(handle) },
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

test('a single sign waits for the rest of a sentence signed with rests (Q5); a whole answer does not', () => {
  const run = first => {
    const clock = fakeClock(), ends = [], labels = [first]
    const detector = createUtteranceEndDetector({ onEnd: reason => ends.push(reason), classify: () => parseState(labels), timers: clock.timers })
    detector.signAdded(); detector.setHandsDown(true)
    return { clock, ends, detector, labels }
  }
  // IX-2 ... hands down ... GO: still one sentence.
  const you = run('IX-2')
  you.clock.advance(S.handsDownMs + 100)
  assert.deepEqual(you.ends, [])
  you.detector.setHandsDown(false); you.labels.push('GO'); you.detector.signAdded()
  you.detector.setHandsDown(true); you.clock.advance(S.handsDownMs)
  assert.deepEqual(you.ends, ['hands-down'], 'two signs: the usual hands-down end')
  // A lone IX-2 still ends, after the longer wait.
  const alone = run('IX-2')
  alone.clock.advance(S.singleSignWaitMs)
  assert.equal(alone.ends.length, 1)
  // YES is a whole answer: ends within the hands-down wait (since D3 the shorter end-of-answer pause may come first).
  const yes = run('YES')
  yes.clock.advance(S.handsDownMs)
  assert.equal(yes.ends.length, 1)
  assert.ok(['hands-down', 'pause'].includes(yes.ends[0]))
})

test('Correct on a left-out sign puts it back in the sentence', () => {
  const message = { id: 'm1', sessionId: 's', source: 'sign', text: 'Where are you going?', timestamp: '2026-12-15T00:00:00Z', confidence: 87,
    glosses: [
      { label: 'IX-2', recognized: 'IX-2', score: .977, decodedBy: 'model' },
      { label: 'GO', recognized: 'GO', score: .999, decodedBy: 'model' },
      { label: 'SCHOOL', recognized: 'SCHOOL', score: .9, decodedBy: 'dropped' },
      { label: 'WHERE', recognized: 'WHERE', score: .999, decodedBy: 'model' },
    ] }
  const [restored] = applyGlossCorrection([message], 'm1', 2, 'SCHOOL')
  assert.equal(restored.glosses[2].decodedBy, 'model')
  assert.notEqual(restored.text, 'Where are you going?')
  const [changed] = applyGlossCorrection([message], 'm1', 2, 'DRINK')
  assert.equal(changed.glosses[2].label, 'DRINK')
  assert.equal(changed.glosses[2].decodedBy, 'model')
  // Correcting another sign keeps the left-out one out.
  const [other] = applyGlossCorrection([message], 'm1', 1, 'COME')
  assert.equal(other.glosses[2].decodedBy, 'dropped')
  assert.equal(other.text, 'Where are you coming from?')
})

test('Other meanings (Q4): only the tense changes, only when no time sign was signed', () => {
  const { sentenceMeanings } = load('src/services/nlp/signsToText.ts')
  const texts = (run, language = 'en') => [...sentenceMeanings(run.split(' '), language).map(m => m.text)]
  assert.deepEqual(texts('IX-2 GO WHERE'), ['Where are you going?', 'Where did you go?', 'Where will you go?'])
  assert.deepEqual(texts('IX-2 GO WHERE', 'fil'), ['Saan ka pumupunta?', 'Saan ka pumunta?', 'Saan ka pupunta?'])
  // Being or wanting: no future reading.
  assert.deepEqual(texts('POSS-2 NAME WHAT'), ['What is your name?', 'What was your name?'])
  // A time sign already says when; a single interjection has nothing to choose.
  assert.deepEqual(texts('YESTERDAY IX-1 GO SCHOOL'), [])
  assert.deepEqual(texts('HELLO'), [])
})

test('Correct -> Other meanings lists the readings not shown, and choosing one replaces the text and the spoken wording', () => {
  const { otherMeanings, applyMeaning } = load('src/services/signCorrections.ts')
  const message = { id: 'm1', sessionId: 's', source: 'sign', text: 'Where are you going?', timestamp: '2026-12-15T00:00:00Z',
    spoken: { text: 'Saan ka pumupunta?', language: 'fil' },
    glosses: [{ label: 'IX-2', recognized: 'IX-2', score: 1, decodedBy: 'model' }, { label: 'GO', recognized: 'GO', score: 1, decodedBy: 'model' },
      { label: 'STUDENT', recognized: 'STUDENT', score: .87, decodedBy: 'dropped' }, { label: 'WHERE', recognized: 'WHERE', score: 1, decodedBy: 'model' }] }
  const options = JSON.parse(JSON.stringify(otherMeanings(message)))
  assert.deepEqual(options, [{ en: 'Where did you go?', spoken: 'Saan ka pumunta?' }, { en: 'Where will you go?', spoken: 'Saan ka pupunta?' }])
  const [chosen] = applyMeaning([message], 'm1', options[0])
  assert.equal(chosen.text, 'Where did you go?')
  assert.equal(chosen.spoken.text, 'Saan ka pumunta?')
  assert.equal(chosen.correctedFrom, 'Where are you going?')
  assert.deepEqual(JSON.parse(JSON.stringify(otherMeanings({ ...message, glosses: message.glosses.slice(0, 1) }))), [], 'one sign: nothing to choose')
})

test('KNOW/SICK and DONT_KNOW/SICK are confusion pairs (owner 2026-12-15: SICK near the forehead read as KNOW, DONT_KNOW)', () => {
  const { confusablePartners } = load('src/services/nlp/confusablePairs.ts')
  assert.ok(confusablePartners('SICK').includes('KNOW'))
  assert.ok(confusablePartners('SICK').includes('DONT_KNOW'))
  assert.ok(confusablePartners('KNOW').includes('SICK'))
})

test('HOW CAN I HELP YOU (owner 2026-12-15): the subject after CAN, HELP read as TEN repaired in the finished sentence', () => {
  assert.equal(say('HOW CAN IX-1 HELP IX-2'), 'How can I help you?')
  assert.equal(say('HOW CAN IX-1 HELP IX-2', 'fil'), 'Paano ko kayang tumulong sa iyo?')
  assert.equal(say('IX-1 CAN HELP IX-2'), 'I can help you.')
  assert.deepEqual(final('GOOD_MORNING HOW:.995 CAN:.976 IX-1 TEN:.9948 IX-2'), { text: 'Good morning. How can I help you?', left: [] })
  // A bare number is not what HOW asks about, and a swap never invents a time ("How will you be tomorrow?").
  assert.notEqual(say('HOW TEN'), 'How are ten?')
  assert.doesNotMatch(final('GOOD_MORNING HOW TEN:.9936 IX-2:.9937').text, /tomorrow/i)
})

test('question words, negation and time are never left out', () => {
  assert.deepEqual(final('HEARING:.999 WHY:.96'), { text: 'Hearing why?', left: [] })
  assert.deepEqual(final('IX-1 NO:.9 GOOD:.9').left, [])
  assert.deepEqual(final('IX-2 SAD YESTERDAY:.8').left, [])
})

test('NO covers only the describing word after it: two sentences (owner 2026-12-15); IX-1 NO keeps its NO', () => {
  assert.equal(say('IX-1 NO GOOD SICK'), 'I am not good. I am sick.')
  assert.equal(say('IX-1 NO GOOD SICK', 'fil'), 'Hindi ako mabuti. May sakit ako.')
  assert.equal(say('IX-1 NO GOOD'), 'I am not good.')
  assert.equal(say('IX-1 GOOD SICK'), 'I am good and sick.')
  assert.equal(say('IX-1 NO'), 'Not me.')
  assert.equal(say('NO'), 'No.')
})

test('NO between two describing words covers only the second (D2, 2026-12-18)', () => {
  assert.equal(say('IX-1 GOOD NO SICK'), 'I am good. I am not sick.')
  assert.equal(say('IX-1 GOOD NO SICK', 'fil'), 'Mabuti ako. Wala akong sakit.')
  assert.equal(say('IX-2 HAPPY NO TIRED'), 'You are happy. You aren\'t tired.')
  assert.equal(say('IX-2 HAPPY NO TIRED', 'fil'), 'Masaya ka. Hindi ka pagod.')
  assert.equal(say('IX-1 GOOD HAPPY NO SICK'), 'I am good and happy. I am not sick.')
  assert.equal(say('IX-1 GOOD HAPPY NO SICK', 'fil'), 'Mabuti at masaya ako. Wala akong sakit.')
})

test('SICK keeps its "may" in a Filipino list of describing words', () => {
  assert.equal(say('IX-1 SICK TIRED', 'fil'), 'May sakit at pagod ako.')
  assert.equal(say('IX-1 NO GOOD SICK TIRED'), 'I am not good. I am sick and tired.')
  assert.equal(say('IX-1 NO GOOD SICK TIRED', 'fil'), 'Hindi ako mabuti. May sakit at pagod ako.')
  assert.equal(say('WHO SICK TIRED', 'fil'), 'Sino ang may sakit at pagod?')
})

test('B6 (owner 2026-12-15): THANK_YOU HELP and the yes/no question with the modal first', () => {
  assert.equal(say('THANK_YOU HELP'), 'Thank you for your help.')
  assert.equal(say('THANK_YOU HELP', 'fil'), 'Salamat sa tulong mo.')
  assert.equal(say('THANK_YOU'), 'Thank you.')
  assert.equal(say('CAN IX-1 HELP IX-2'), 'Can I help you?')
  assert.equal(say('CAN IX-1 HELP IX-2', 'fil'), 'Kaya ko bang tumulong sa iyo?')
  assert.equal(say('CAN IX-2 HELP IX-1'), 'Can you help me?')
  // Subject first stays a statement; a question word keeps its own question.
  assert.equal(say('IX-1 CAN HELP IX-2'), 'I can help you.')
  assert.equal(say('HOW CAN IX-1 HELP IX-2'), 'How can I help you?')
})
