const { test } = require('node:test')
const assert = require('node:assert/strict')
const load = require('../scripts/loadTypeScript.cjs')

// The NLP layer (src/services/nlp): speech -> FSL glosses and signs -> sentences.
// Wording and FSL rules are drafts for review by Deaf FSL signers and native speakers.

const { textToGlosses } = load('src/services/signs/textToGlosses.ts')
const { signsToSentenceDetailed } = load('src/services/speech/signSpeech.ts')
const { AVATAR_SIGN_LABELS } = load('src/services/signs/signCatalog.ts')
const { SIGN_LEXICON, NEGATIVE_SIGNS } = load('src/services/nlp/signLexicon.ts')
const morphology = load('src/services/nlp/morphology.ts')

const glosses = text => textToGlosses(text)
  .map(t => t.kind === 'sign' ? t.label : t.kind === 'fingerspell' ? `fs:${t.text}` : `[${t.text}]`).join(' ')
const say = (signs, language) => signsToSentenceDetailed(signs.split(' '), language)

test('every avatar sign has grammar facts', () => {
  for (const label of AVATAR_SIGN_LABELS) assert.ok(SIGN_LEXICON[label] || NEGATIVE_SIGNS[label], label)
})

test('lemmatization is dictionary-guided, for English and Filipino', () => {
  assert.ok(morphology.englishLemmas('eating').includes('eat'))
  assert.ok(morphology.englishLemmas('stopped').includes('stop'))
  assert.ok(morphology.englishLemmas('went').includes('go'))
  assert.ok(morphology.englishLemmas('families').includes('family'))
  assert.ok(morphology.filipinoLemmas('kumakain').includes('kain'))
  assert.ok(morphology.filipinoLemmas('naghihintay').includes('hintay'))
  assert.ok(morphology.filipinoLemmas('pupunta').includes('punta'))
  assert.ok(morphology.filipinoLemmas('umiinom').includes('inom'))
  assert.equal(morphology.filipinoLink('tatlo'), 'tatlong')
  assert.equal(morphology.filipinoLink('apat'), 'apat na')
  assert.equal(morphology.filipinoLink('alin'), 'aling')
  assert.equal(morphology.withoutLigature('akong'), 'ako')
  assert.deepEqual([...morphology.expandContractions("don't")], ['do', 'not'])
  assert.deepEqual([...morphology.expandContractions("I'm")], ['i', 'am'])
})

test('speech -> sign: word forms, negation and FSL order', () => {
  assert.equal(glosses('I went to school yesterday'), 'YESTERDAY IX-1 GO SCHOOL')
  assert.equal(glosses("I'm eating"), 'IX-1 EAT')
  assert.equal(glosses('She is drinking water'), 'IX-3 DRINK WATER')
  assert.equal(glosses('What is your name?'), 'POSS-2 NAME WHAT')
  assert.equal(glosses("I don't want water"), 'IX-1 WANT WATER NO')
  assert.equal(glosses('I am not tired'), 'IX-1 TIRED NO')
  assert.equal(glosses('Please wait'), 'WAIT PLEASE')
  assert.equal(glosses('How are you?'), 'IX-2 HOW')
  assert.equal(glosses('We are learning sign language'), 'IX-1pl LEARN SIGN')
  assert.equal(glosses('Tomorrow I will go to school with my friend'), 'TOMORROW IX-1 GO SCHOOL WITH POSS-1 FRIEND')
  // "is" is a function word, never lemmatized to "i".
  assert.equal(glosses('It is good'), '[it] GOOD')
})

test('speech -> sign: Filipino pronouns, affixes and negation', () => {
  assert.equal(glosses('Gusto ko ng tubig'), 'IX-1 WANT WATER')
  assert.equal(glosses('Hindi ko alam'), 'IX-1 DONT_KNOW')
  assert.equal(glosses('Pagod ako'), 'IX-1 TIRED')
  assert.equal(glosses('Saan ka pupunta bukas?'), 'TOMORROW IX-2 GO WHERE')
  assert.equal(glosses('Wala akong pera'), 'IX-1 HAVE MONEY NO')
  assert.equal(glosses('Nanay ko ay may sakit'), 'POSS-1 MOTHER SICK')
  assert.equal(glosses('Ayaw ko ng tubig'), 'IX-1 WANT WATER NO')
})

test('speech -> sign: names are marked for fingerspelling', () => {
  assert.equal(glosses('My name is Joem'), 'POSS-1 NAME fs:JOEM')
  assert.equal(glosses('my name is ana'), 'POSS-1 NAME fs:ANA')
  assert.equal(glosses('Hello, Maria'), 'HELLO fs:MARIA')
  assert.equal(glosses('Appointment tomorrow'), 'TOMORROW [appointment]', 'a capitalized first word is not a name')
})

test('signs -> English sentences', () => {
  const cases = {
    'IX-1 WANT WATER': 'I want water.',
    'POSS-2 NAME WHAT': 'What is your name?',
    'IX-1 TIRED': 'I am tired.',
    'POSS-1 MOTHER SICK TODAY': 'My mother is sick today.',
    'YESTERDAY IX-1 GO SCHOOL': 'I went to school yesterday.',
    'TOMORROW IX-1 GO SCHOOL WITH POSS-1 FRIEND': 'I will go to school with my friend tomorrow.',
    'IX-2 GO WHERE': 'Where are you going?',
    'SCHOOL WHERE': 'Where is the school?',
    'IX-2 HOW': 'How are you?',
    'IX-1 HAVE THREE FRIEND': 'I have three friends.',
    'IX-1 HAVE MONEY NO': "I don't have money.",
    'IX-2 WANT WHAT': 'What do you want?',
    'IX-1 NEED HELP': 'I need help.',
    'IX-2 HELP IX-1 PLEASE': 'Please help me.',
    'STOP': 'Stop.',
    'IX-1 WANT GO SCHOOL': 'I want to go to school.',
    'IX-1 CANT GO': "I can't go.",
    'POSS-1 FATHER TEACHER': 'My father is a teacher.',
    'IX-3 EAT': 'He/she is eating.',
    'WHO TIRED': 'Who is tired?',
    'IX-2 SAD WHY': 'Why are you sad?',
    'GOOD_MORNING IX-2 HOW': 'Good morning. How are you?',
    'IX-1 TIRED IX-1 WANT GO': 'I am tired. I want to go.',
    'IX-2 DRINK WATER YESTERDAY': 'You drank water yesterday.',
    'IX-1 TIRED NO': 'I am not tired.',
    'IX-2 GO SCHOOL WHEN': 'When will you go to school?',
    'YES IX-1 FINE': 'Yes. I am fine.',
  }
  for (const [signs, expected] of Object.entries(cases)) assert.equal(say(signs, 'en').text, expected, signs)
  assert.equal(say('IX-1 WANT WATER', 'en').source, 'grammar')
  assert.equal(say('WAIT PLEASE', 'en').source, 'curated', 'the reviewed Lab captions still come first')
})

test('signs -> Filipino sentences', () => {
  const cases = {
    'IX-1 WANT WATER': 'Gusto ko ng tubig.',
    'IX-1 DONT_UNDERSTAND': 'Hindi ko naiintindihan.',
    'IX-1 TIRED': 'Pagod ako.',
    'IX-1 TIRED NO': 'Hindi ako pagod.',
    'POSS-1 MOTHER SICK TODAY': 'May sakit ang nanay ko ngayon.',
    'YESTERDAY IX-1 GO SCHOOL': 'Pumunta ako sa paaralan kahapon.',
    'SCHOOL WHERE': 'Nasaan ang paaralan?',
    'IX-2 HOW': 'Kumusta ka?',
    'IX-1 HAVE THREE FRIEND': 'May tatlong kaibigan ako.',
    'IX-1 HAVE MONEY NO': 'Wala akong pera.',
    'IX-2 WANT WHAT': 'Ano ang gusto mo?',
    'IX-1 NEED HELP': 'Kailangan ko ng tulong.',
    'IX-2 HELP IX-1 PLEASE': 'Pakiusap, tulungan mo ako.',
    'IX-1 WANT GO SCHOOL': 'Gusto kong pumunta sa paaralan.',
    'IX-1 HARD_OF_HEARING': 'Mahina ang pandinig ko.',
    'POSS-1 FATHER TEACHER': 'Guro ang tatay ko.',
    'IX-2 SAD WHY': 'Bakit ka malungkot?',
    'IX-2 GO SCHOOL WHEN': 'Kailan ka pupunta sa paaralan?',
    'WHICH ROOM': 'Aling kuwarto?',
  }
  for (const [signs, expected] of Object.entries(cases)) assert.equal(say(signs, 'fil').text, expected, signs)
})

test('signs -> text never fails: every label and pair gives a sentence', () => {
  const labels = [...AVATAR_SIGN_LABELS]
  for (const language of ['en', 'fil']) {
    for (const a of labels) {
      for (const b of labels) {
        const { text } = signsToSentenceDetailed([a, b], language)
        assert.ok(text && !/undefined|null|NaN|\s{2}/.test(text), `${a} ${b} (${language}): ${text}`)
      }
    }
  }
  assert.equal(say('PIZZA', 'en').source, 'word-for-word')
  assert.equal(say('FAMILY FRIEND', 'fil').source, 'word-for-word', 'two bare nouns may be a compound')
})
