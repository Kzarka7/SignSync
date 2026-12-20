// Plan D6 (owner, 2026-12-20): signed numbers print as digits, as the browser's speech engine writes them,
// and the voice still says them right.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const load = require('../scripts/loadTypeScript.cjs')

const { signsToSentenceDetailed } = load(path.resolve('src/services/speech/signSpeech.ts'))
const { numbersAsDigits, speakableNumbers } = load(path.resolve('src/services/speech/numberDigits.ts'))
const say = (signs, language = 'en') => signsToSentenceDetailed(signs.split(' '), language).text

test('a counted noun takes the digit, in both languages', () => {
  assert.equal(say('IX-1 HAVE TWO FRIEND'), 'I have 2 friends.')
  assert.equal(say('IX-1 HAVE TWO FRIEND', 'fil'), 'May 2 kaibigan ako.')
  assert.equal(say('IX-1 HAVE FOUR FRIEND', 'fil'), 'May 4 kaibigan ako.', 'the "na" linker goes too')
})

test('NUMBER and a number sign: "Number 2", several digits read together', () => {
  assert.equal(say('NUMBER TWO'), 'Number 2.')
  assert.equal(say('NUMBER TWO', 'fil'), 'Numero 2.')
  assert.equal(say('NUMBER ONE ONE'), 'Number 11.')
  assert.equal(say('ROOM TWO FIVE'), 'Room 25.')
})

test('a number signed alone is its digit; ten is 10', () => {
  assert.equal(say('ONE'), '1.')
  assert.equal(say('THREE', 'fil'), '3.')
  assert.equal(numbersAsDigits('Ten.', ['TEN'], 'en'), '10.')
})

test('only signed numbers change: other words that look alike stay', () => {
  assert.equal(numbersAsDigits('Someone has one.', ['ONE'], 'en'), 'Someone has 1.')
  assert.equal(numbersAsDigits('Isa pa.', ['WHAT'], 'fil'), 'Isa pa.')
})

test('the voice: English as written; Filipino gets lone 1-10 back as words, linked', () => {
  assert.equal(speakableNumbers('I have 2 friends.', 'en'), 'I have 2 friends.')
  assert.equal(speakableNumbers('Numero 2.', 'fil'), 'Numero dalawa.')
  assert.equal(speakableNumbers('May 2 kaibigan ako.', 'fil'), 'May dalawang kaibigan ako.')
  assert.equal(speakableNumbers('May 4 kaibigan ako.', 'fil'), 'May apat na kaibigan ako.')
  assert.equal(speakableNumbers('10 taon.', 'fil'), 'sampung taon.')
  // Longer numbers, times and amounts are left to the voice.
  assert.equal(speakableNumbers('Kuwarto 204.', 'fil'), 'Kuwarto 204.')
  assert.equal(speakableNumbers('Alas 2:30.', 'fil'), 'Alas 2:30.')
  assert.equal(speakableNumbers('₱5 lang.', 'fil'), '₱5 lang.')
})

test('the synthesis hook gives the voice the speakable form and keeps the shown text', () => {
  const hook = require('node:fs').readFileSync(path.resolve('src/hooks/useSpeechSynthesis.ts'), 'utf8')
  assert.match(hook, /service\.speak\(speakableNumbers\(next\.text, next\.language\), \{/)
  assert.match(hook, /setLastSpoken\(next\)/)
})
