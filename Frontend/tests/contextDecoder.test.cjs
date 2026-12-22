const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

// The sentence decoder (src/services/nlp/contextDecoder.ts): a sign's reading
// depends on the sentence around it. See "2026-12-14 Sentence Construction Plan".

const { decodeSigns, candidatesFor } = load('src/services/nlp/contextDecoder.ts')
const { signsToSentenceDetailed } = load('src/services/speech/signSpeech.ts')

// "NUMBER V@0.9" -> signs 700 ms apart; "X~Y@.5" adds a runner-up Y at score .5.
function signs(text, gapMs = 700) {
  return text.split(' ').map((token, index) => {
    const [main, alt] = token.split('~')
    const [label, score = '0.95'] = main.split('@')
    const alternatives = [{ label, score: Number(score) }]
    if (alt) { const [altLabel, altScore] = alt.split('@'); alternatives.push({ label: altLabel, score: Number(altScore) }) }
    return { requestId: `r${index}`, label, score: Number(score), decisionMs: index * gapMs, alternatives }
  })
}
const decode = (text, context = {}, gapMs) => decodeSigns(signs(text, gapMs), context)
const readings = (text, context, gapMs) => decode(text, context, gapMs).signs.map(sign => sign.reading).join(' ')
const sentence = (text, language = 'en', context = {}) => signsToSentenceDetailed(decode(text, context).labels, language).text

test('TWO and V are one form: the sentence decides, whatever the model picked', () => {
  assert.equal(readings('NUMBER V'), 'NUMBER TWO')
  assert.equal(readings('NUMBER TWO'), 'NUMBER TWO')
  assert.equal(sentence('NUMBER V'), 'Number 2.')
  assert.equal(sentence('NUMBER V', 'fil'), 'Numero 2.')
  assert.equal(readings('V'), 'TWO', 'a lone letter among signs is unlikely')
  assert.equal(readings('IX-1 HAVE V FRIEND'), 'IX-1 HAVE TWO FRIEND')
  assert.equal(sentence('IX-1 HAVE V FRIEND'), 'I have 2 friends.')
  assert.equal(readings('J O TWO'), 'J O V', 'inside a run of letters it is the letter')
  assert.equal(readings('TWO I C'), 'V I C')
  assert.equal(sentence('POSS-1 NAME V I C'), 'My name is Vic.')
  assert.equal(sentence('POSS-1 NAME TWO I C', 'fil'), 'Vic ang pangalan ko.')
  // The model's score is the same for both, even at 100 %.
  assert.equal(readings('NUMBER V@1'), 'NUMBER TWO')
  const decoded = decode('NUMBER V').signs[1]
  assert.equal(decoded.recognized ?? decoded.label, 'V', 'the model output is kept')
  assert.equal(decoded.decodedBy, 'class')
})

test('WAVE_GREETING reads as HELLO or GOODBYE from the context', () => {
  assert.equal(sentence('WAVE_GREETING IX-1 DEAF'), 'Hello. I am deaf.')
  assert.equal(sentence('WAVE_GREETING'), 'Hello.')
  assert.equal(sentence('THANK_YOU WAVE_GREETING'), 'Thank you. Goodbye.')
  assert.equal(sentence('THANK_YOU WAVE_GREETING', 'fil'), 'Salamat. Paalam.')
  // Owner 2026-12-15 (Q1): position in the sentence, plus whether the conversation is closing.
  assert.equal(sentence('WAVE_GREETING', 'en', { staffFarewell: true }), 'Goodbye.', 'alone, after staff says thanks or bye')
  assert.equal(sentence('WAVE_GREETING', 'en', { signerThanked: true }), 'Goodbye.', 'alone, after the signer thanked')
  assert.equal(readings('WAVE_GREETING IX-1 GO', { staffFarewell: true, signerThanked: true }), 'HELLO IX-1 GO', 'it opens the sentence')
  assert.equal(readings('IX-1 GO WAVE_GREETING'), 'IX-1 GO GOODBYE', 'it ends the sentence')
  assert.equal(decode('THANK_YOU WAVE_GREETING').signs[1].decodedBy, 'class')
})

test('NAME read as CORRECT is put back when only NAME fits the sentence', () => {
  const final = text => decodeSigns(signs(text), {}, { allowDrops: true }).signs.map(sign => sign.reading).join(' ')
  assert.equal(final('POSS-2 CORRECT@.94 WHAT@.998'), 'POSS-2 NAME WHAT')
  assert.equal(final('IX-2 CORRECT@.94'), 'IX-2 CORRECT', 'a sentence that already fits is kept')
  assert.equal(final('POSS-2 CORRECT@.996 WHAT@.998'), 'POSS-2 CORRECT WHAT', 'a confident sign is never changed')
})

test('letter runs become words, split by a long pause', () => {
  assert.deepEqual([...decode('J O N').labels], ['FS:JON'])
  assert.deepEqual([...decode('J O N', {}, 5000).labels], ['FS:J', 'FS:O', 'FS:N'])
  assert.deepEqual([...decode('IX-1 J O N').labels], ['IX-1', 'FS:JON'])
  assert.equal(sentence('IX-1 J O N'), 'I am Jon.')
})

test('a confusion partner wins only when the sign is doubtful and the sentence clearly prefers it', () => {
  // MONEY/BAD are a confusion pair: "POSS-1 MOTHER BAD" parses, "POSS-1 MOTHER MONEY" does not.
  assert.equal(readings('POSS-1 MOTHER MONEY@.55~BAD@.45'), 'POSS-1 MOTHER BAD')
  assert.equal(decode('POSS-1 MOTHER MONEY@.55~BAD@.45').signs[2].decodedBy, 'context')
  // Low score alone is enough: the partner is costed at what the model left over (1 - score).
  assert.equal(readings('POSS-1 MOTHER MONEY@.8'), 'POSS-1 MOTHER BAD')
  // ...but a parse alone (+3) is not enough to overturn a 0.9 sign (partner costs log(.1) - 1).
  assert.equal(readings('POSS-1 MOTHER MONEY@.9'), 'POSS-1 MOTHER MONEY')
  // A confident pick stays, even if the partner would parse better.
  assert.equal(readings('POSS-1 MOTHER MONEY@.999'), 'POSS-1 MOTHER MONEY')
  // A runner-up that is not a confusion partner is never used (SCHOOL/SICK is not a pair).
  assert.equal(readings('POSS-1 MOTHER SCHOOL@.55~SICK@.45'), 'POSS-1 MOTHER SCHOOL')
  // A partner that doesn't help changes nothing.
  assert.equal(readings('IX-1@.6~IX-1pl@.4 TIRED'), 'IX-1 TIRED')
  // The decoder never makes a repeat out of two different signs (MOTHER/WATER are a pair).
  assert.notEqual(readings('POSS-1 MOTHER WATER@.6').split(' ')[2], 'MOTHER')
})

test('owner camera test: THURSDAY between letters is the letter H when doubtful', () => {
  const john = 'POSS-1@.992 NAME@.998 J@.99999 O@.990 THURSDAY@.9937 N@.9954'
  assert.equal(readings(john), 'POSS-1 NAME J O H N')
  assert.equal(sentence(john), 'My name is John.')
  assert.equal(sentence(john, 'fil'), 'John ang pangalan ko.')
  assert.equal(decode(john).signs[4].decodedBy, 'context')
  assert.equal(decode(john).signs[4].label, 'THURSDAY', 'the model output is kept')
  // A confident THURSDAY stays, even between letters.
  assert.equal(readings('POSS-1@.992 NAME@.998 J@.99999 O@.990 THURSDAY@.9999 N@.9954'), 'POSS-1 NAME J O THURSDAY N')
  // A doubtful THURSDAY in a sentence that fits it stays THURSDAY.
  assert.equal(readings('IX-1 GO SCHOOL THURSDAY@.97'), 'IX-1 GO SCHOOL THURSDAY')
})

test('confident, correct signs from the owner camera test are never changed', () => {
  // Each message of the 2026-12-14 Live conversation export, at its recorded scores.
  for (const text of ['YES@.9974', 'HOW@.99999 IX-2@.99998', 'IX-2@.9787 NAME@.9932 WHAT@.9994',
    'IX-1@.9614 NO@.9983 GOOD@.9999', 'A@.9998', 'O@.9987 K@.9445', 'B@.99994 A@.99992 Y@.9811 O@.9915 T@.9976',
    'A@.99991 B@.9994 HEARING@.9991', 'KNOW@.9920 B@.9996', 'IX-1pl@.99999 NO@.9949 O@.9907 K@.9918']) {
    assert.equal(readings(text, {}, 1500), text.replace(/@[\d.]+/g, ''), text)
  }
})

test('unrelated signs keep the model reading, and idle outputs are dropped', () => {
  assert.equal(readings('IX-1 WANT WATER'), 'IX-1 WANT WATER')
  assert.equal(readings('IDLE IX-1 TIRED'), 'IX-1 TIRED')
  assert.equal(decode('IX-1 WANT WATER').signs.every(sign => sign.decodedBy === 'model'), true)
  assert.deepEqual(JSON.parse(JSON.stringify(candidatesFor({ requestId: 'x', label: 'TIRED', score: .999, decisionMs: 0 }).map(c => c.reading))), ['TIRED'])
  // A doubtful sign brings its confusion partners, each costing more than the model's pick.
  const doubtful = candidatesFor({ requestId: 'x', label: 'TIRED', score: .9, decisionMs: 0 })
  assert.deepEqual(JSON.parse(JSON.stringify(doubtful.map(c => c.reading))).sort(), ['GRANDMOTHER', 'SLOW', 'TIRED', 'YESTERDAY'])
  assert.ok(doubtful.filter(c => c.reading !== 'TIRED').every(c => c.logp < Math.log(.9) - 3))
  // No partners at all: only the model's pick.
  assert.deepEqual(JSON.parse(JSON.stringify(candidatesFor({ requestId: 'x', label: 'SCHOOL', score: .5, decisionMs: 0 }).map(c => c.reading))), ['SCHOOL'])
})

test('replay fixes: one sign confirmed twice is said once; only an opening greeting counts', () => {
  assert.deepEqual([...decode('BAD BAD').labels], ['BAD'])
  assert.equal(sentence('IX-1 TIRED TIRED'), 'I am tired.')
  assert.deepEqual([...decode('A N N A').labels], ['FS:ANNA'], 'letters may double')
  assert.equal(sentence('ROOM TWO TWO'), 'Room 22.', 'numbers may repeat')
  assert.equal(readings('V V', {}, 2500), 'V V', 'repeated letters stay letters')
  assert.equal(readings('BAD BAD'), 'BAD BAD', 'both signs keep their readings for the log')
  const { decoderContextFrom } = load('src/services/nlp/contextDecoder.ts')
  // Greeting earlier no longer makes later waves GOODBYE (owner 2026-12-15): the exported conversation
  // "Hello." then WAVE POSS-1 NAME J O H N read "Goodbye. My ..."; it opens the sentence, so it is "Hello".
  const greeted = [{ source: 'sign', text: 'Hello.', glosses: [{ label: 'HELLO' }] }]
  assert.equal(sentence('WAVE_GREETING POSS-1 NAME J O H N', 'en', decoderContextFrom(greeted)).startsWith('Hello.'), true)
  assert.equal(sentence('WAVE_GREETING', 'en', decoderContextFrom(greeted)), 'Hello.', 'alone, conversation not closing')
})

test('owner camera test: the sentences now say only what was signed', () => {
  assert.equal(sentence('HOW@.99999'), 'How?')
  assert.equal(sentence('HOW@.99999', 'fil'), 'Paano?')
  assert.equal(sentence('HOW@.99999 IX-2@.99998'), 'How are you?')
  assert.equal(sentence('IX-2@.9787 NAME@.9932 WHAT@.9994'), 'What is your name?')
  assert.equal(sentence('IX-1@.9614 NO@.9983 GOOD@.9999'), 'I am not good.')
})

test('fingerspelled words: OK reads "Okay"; letters at signing pace stay one word; names stay as written', () => {
  // Owner camera test: "O K" printed "O K." and "We aren't Ok.". Letters land ~2.4 s apart on camera.
  assert.deepEqual([...decode('O K', {}, 2400).labels], ['FS:OK'])
  assert.equal(sentence('O@.9987 K@.9445'), 'Okay.')
  assert.equal(signsToSentenceDetailed(decode('O K', {}, 2400).labels, 'fil').text, 'Okay.')
  assert.equal(sentence('IX-1pl@.99999 NO@.9949 O@.9907 K@.9918'), "We aren't okay.")
  assert.equal(sentence('IX-1pl@.99999 NO@.9949 O@.9907 K@.9918', 'fil'), 'Hindi tayo okay.')
  // Even split by a long pause, O and K together are the known word.
  assert.deepEqual([...decode('O K', {}, 5000).labels], ['FS:OK'])
  // A 5-letter name at camera pace is one word, said as written.
  assert.deepEqual([...decode('B A Y O T', {}, 2400).labels], ['FS:BAYOT'])
  assert.equal(sentence('POSS-1 NAME V I C'), 'My name is Vic.')
})

// Owner camera test 2026-12-14: H inside a spelled name was read as THURSDAY, HOW alone became "How are you?",
// and O K stayed two letters. The H case is covered above (doubtful THURSDAY between letters).
test('O K reads as okay and HOW alone stays a question word', () => {
  const finished = text => decodeSigns(signs(text, 2400), {}, { allowDrops: true }).labels.join(' ')
  assert.equal(finished('O@.9987 K@.9445'), 'FS:OK')
  assert.equal(finished('IX-1pl@1 NO@.9949 O@.9907 K@.9918'), 'IX-1pl NO FS:OK')
  assert.equal(finished('HOW@.9999'), 'HOW')
})
