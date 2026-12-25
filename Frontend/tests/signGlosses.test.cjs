const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const load = require('../scripts/loadTypeScript.cjs')

const catalog = load('src/services/signs/signCatalog.ts')
const { textToGlosses, glossLabels } = load('src/services/signs/textToGlosses.ts')
const { FILIPINO } = load('src/services/speech/signSpeech.ts')
const show = text => textToGlosses(text).map(t => t.kind === 'sign' ? t.label : `[${t.text}]`).join(' ')

test('the catalog matches the avatar GLB: 100 live signs, PARENTS, GRANDPARENTS, 12 pronouns and A-Z', () => {
  assert.equal(catalog.LIVE_SIGN_LABELS.length, 100)
  assert.equal(catalog.AVATAR_SIGN_LABELS.length, 114)
  assert.equal(new Set(catalog.AVATAR_SIGN_LABELS).size, 114)
  assert.equal(catalog.AVATAR_CLIP_LABELS.length, 140)
  assert.equal(new Set(catalog.AVATAR_CLIP_LABELS).size, 140)
  assert.ok(catalog.ALPHABET_LABELS.every(catalog.isLetterLabel))
  assert.ok(!catalog.AVATAR_SIGN_LABELS.some(catalog.isLetterLabel), 'no sign label looks like a letter')
  const glb = '../blender/export/signsync_avatar.glb'
  if (fs.existsSync(glb)) {
    const bytes = fs.readFileSync(glb)
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString())
    const animations = json.animations.map(a => a.name.replace(/^sign_/, ''))
    // The Blender export may be older than GRANDPARENTS (2026-12-26) and the letter clips (blender/ is
    // committed by its own lane); the synced manifest test (avatarSync.test.cjs) requires all of them.
    const signs = animations.filter(a => !catalog.isLetterLabel(a))
    const expected = catalog.AVATAR_SIGN_LABELS.filter(label => label !== 'GRANDPARENTS' || signs.includes(label))
    assert.deepEqual([...expected].sort(), signs.sort())
    const letters = animations.filter(catalog.isLetterLabel).sort()
    if (letters.length) assert.deepEqual(letters, [...catalog.ALPHABET_LABELS])
  }
})

test('every avatar sign is in exactly one category and has a meaning and a Filipino word', () => {
  const placed = catalog.SIGN_CATEGORIES.flatMap(c => [...c.labels])
  assert.deepEqual([...placed].sort(), [...catalog.AVATAR_SIGN_LABELS].sort())
  for (const label of catalog.AVATAR_SIGN_LABELS) {
    assert.ok(catalog.signMeaning(label).length > 0, label)
    assert.ok(FILIPINO[label], `Filipino for ${label}`)
  }
  assert.equal(catalog.signMeaning('THANK_YOU'), 'Thank you')
  assert.equal(catalog.signMeaning('IX-1'), 'I/Me')
  assert.ok(catalog.relatedSigns('MOTHER').includes('PARENTS'))
  assert.ok(!catalog.relatedSigns('MOTHER').includes('MOTHER'))
  assert.ok(catalog.relatedSigns('PARENTS').includes('GRANDPARENTS'))
  assert.equal(catalog.categoryOf('GRANDPARENTS'), catalog.categoryOf('PARENTS'))
})

test('speech becomes signs, longest phrase first, in English and Filipino, in FSL order', () => {
  assert.equal(show('Hello, thank you! Where is the school?'), 'HELLO THANK_YOU SCHOOL WHERE')
  assert.equal(show('Good morning po, salamat'), 'GOOD_MORNING THANK_YOU')
  assert.equal(show("I don't understand, can you help me?"), 'IX-1 DONT_UNDERSTAND CAN IX-2 HELP IX-1')
  assert.equal(show('My mother is sick today'), 'TODAY POSS-1 MOTHER SICK')
  assert.equal(show('Nasaan ang paaralan?'), 'SCHOOL WHERE')
  assert.equal(show('I have 3 friends'), 'IX-1 HAVE THREE FRIEND')
  assert.equal(show('Where are my grandparents?'), 'POSS-1 GRANDPARENTS WHERE')
  assert.equal(show('Nasaan ang mga lolo at lola?'), 'GRANDPARENTS WHERE')
})

test('words without a sign are kept as words, never guessed', () => {
  const tokens = textToGlosses('appointment tomorrow')
  assert.deepEqual(JSON.parse(JSON.stringify(tokens)), [{ kind: 'sign', label: 'TOMORROW', source: 'tomorrow' }, { kind: 'word', text: 'appointment' }])
  assert.deepEqual([...glossLabels(tokens)], ['TOMORROW'])
  assert.equal(textToGlosses('  ...  ').length, 0)
})

test('numbers, times, dates and money give number signs, digit by digit above ten, zero fingerspelled (plan E5)', () => {
  assert.equal(show("Come at 3 o'clock."), 'COME THREE', "o'clock is dropped: the number carries the time")
  assert.equal(show('See you tomorrow at 9.'), 'TOMORROW [SEE] IX-2 NINE')
  assert.equal(show('Go to room 204.'), 'GO ROOM TWO [O] FOUR')
  assert.equal(show('It costs ₱50.'), '[it] FIVE [O] MONEY', 'one MONEY for the price, not one for "costs" as well')
  assert.equal(show('It costs 1,500 pesos.'), '[it] ONE FIVE [O] [O] MONEY')
  assert.equal(show('Magbayad ka ng 20 piso.'), 'IX-2 TWO [O] MONEY')
  assert.equal(show('The class is at 10:30.'), '[class] TEN THREE [O]')
  assert.equal(show('Today is December 19.'), 'TODAY [DECEMBER] ONE NINE')
  assert.equal(show('I want 10.'), 'IX-1 WANT TEN', 'one to ten keep their own signs')
  const zero = textToGlosses('room 204').find(t => t.kind === 'fingerspell')
  assert.deepEqual(JSON.parse(JSON.stringify(zero)), { kind: 'fingerspell', text: 'O' })
})

test('numbers written as words read as digits, in English and Filipino (plan E4 follow-up)', () => {
  // The A2 speech phrases that write numbers as words.
  assert.equal(show("The registrar's office is on the second floor."), '[registrar] [office] TWO [floor]')
  assert.equal(show('Classes start at seven thirty tomorrow.'), 'TOMORROW [classes] [start] SEVEN THREE [O]')
  assert.equal(show('Ask for Mister Reyes in room twelve.'), '[ASK] [MISTER] [REYES] ROOM ONE TWO')
  assert.equal(show('Your number is forty two.'), 'POSS-2 NUMBER FOUR TWO')
  assert.equal(show("Come back at three o'clock on the fifteenth."), 'COME [BACK] THREE ONE FIVE')
  assert.equal(show('Nasa ikalawang palapag po ang opisina ng registrar.'), '[nasa] TWO [palapag] [opisina] [registrar]')
  assert.equal(show('Magsisimula ang klase bukas ng alas siyete y medya.'), 'TOMORROW [magsisimula] [klase] SEVEN THREE [O]')
  assert.equal(show('Hanapin ninyo si Ginoong Reyes sa silid labindalawa.'), '[hanapin] IX-2pl [GINOONG] [REYES] ROOM ONE TWO')
  assert.equal(show("Ang numero ninyo ay apatnapu't dalawa."), 'POSS-2pl NUMBER FOUR TWO')
  assert.equal(show('Bumalik po kayo ng alas tres sa ika-labinlima.'), '[bumalik] IX-2pl THREE ONE FIVE')
  // Composition: hundreds with "and"/"at", hyphens, ordinals after tens, teens with a separate "labing".
  assert.equal(show('Room two hundred and four.'), 'ROOM TWO [O] FOUR')
  assert.equal(show('forty-two'), 'FOUR TWO')
  assert.equal(show('the twenty first'), 'TWO ONE')
  assert.equal(show('nineteen ninety'), 'ONE NINE NINE [O]', 'tens after a teen start a new number')
  assert.equal(show('a hundred pesos'), 'ONE [O] [O] MONEY')
  assert.equal(show('labing-isa'), 'ONE ONE')
  assert.equal(show('sandaan at lima'), 'ONE [O] FIVE')
  assert.equal(show('ika-15'), 'ONE FIVE')
  assert.equal(show('alas 7'), 'SEVEN')
  // Not numbers: "a second", "First,", "ikaw"; one to ten keep their own signs.
  assert.equal(show('Wait a second.'), 'WAIT [second]')
  assert.equal(show('First, sign the form.'), '[first] SIGN [FORM]')
  assert.equal(show('ikaw'), 'IX-2')
  assert.equal(show('dalawang beses sa isang araw'), 'TWO [beses] ONE DAY')
  assert.equal(show('I have ten friends.'), 'IX-1 HAVE TEN FRIEND')
})

test('common reply words use a sign the avatar already has (plan E4 follow-up)', () => {
  assert.equal(show('Can you repeat that?'), 'CAN IX-2 AGAIN [that]')
  assert.equal(show('How can I assist you?'), 'CAN IX-1 HELP IX-2 HOW')
  assert.equal(show('Ano ang maitutulong ko?'), 'IX-1 HELP WHAT')
  assert.equal(show('Inumin ang gamot.'), 'DRINK [gamot]')
  assert.equal(show('Please be quick.'), 'FAST PLEASE')
  assert.equal(show('That is a mistake.'), '[that] WRONG')
  assert.equal(show('One moment please.'), 'WAIT PLEASE', '"one moment" is WAIT, not ONE WAIT')
  assert.equal(show('Teka lang.'), 'WAIT')
  assert.equal(show('You can leave now.'), 'TODAY IX-2 CAN GO')
  assert.equal(show('Do you have food?'), 'IX-2 HAVE EAT')
  assert.equal(show('Magbayad sa cashier.'), 'MONEY [cashier]')
  assert.equal(show('How much is the fee?'), '[MUCH] MONEY HOW')
  assert.equal(show('Where is the pain?'), 'SICK WHERE')
  assert.equal(show('It is under the table.'), '[it] DOWN [table]')
  assert.equal(show('Take it twice a day.'), '[take] [it] TWO DAY')
  // Number gaps seen in saved replies: digits with an ordinal ending, and "alas-3".
  assert.equal(show('Come back on the 15th.'), 'COME [BACK] ONE FIVE')
  assert.equal(show('Bumalik ng alas-3.'), '[bumalik] THREE')
  assert.equal(show('Sa silid 12.'), 'ROOM ONE TWO')
  // Unchanged: LEFT stays the direction sign; 2 stays TWO.
  assert.equal(show('Go left.'), 'GO LEFT')
  assert.equal(show('I have 2 friends.'), 'IX-1 HAVE TWO FRIEND')
})

test('Filipino first-person refusals keep the actor and negation through contraction', () => {
  assert.equal(show('Ayoko!'), 'IX-1 WANT NO')
  assert.equal(show('Ayokong kumain.'), 'IX-1 WANT EAT NO')
  assert.equal(show('AYOKO ng tubig.'), show('Ayaw ko ng tubig.'))
  assert.equal(show('Ayokong kumain.'), show('Ayaw kong kumain.'))
})

test('a saved reply records the avatar signs in order, fingerspelled names as fs-NAME, and words with no sign (plan F3)', () => {
  const { avatarRecord } = load('src/services/signs/textToGlosses.ts')
  const tokens = textToGlosses('My name is Maria, thank you')
  const record = avatarRecord('My name is Maria, thank you')
  assert.deepEqual(JSON.parse(JSON.stringify(record.avatarGlosses)), [...tokens].flatMap(t => t.kind === 'sign' ? [t.label] : t.kind === 'fingerspell' ? [`fs-${t.text}`] : []))
  assert.ok(record.avatarGlosses.includes('fs-MARIA'), show('My name is Maria, thank you'))
  const unsigned = avatarRecord('Please sign the zxqvwk form')
  assert.ok(unsigned.unsignedWords.includes('zxqvwk'), show('Please sign the zxqvwk form'))
  assert.ok(!unsigned.avatarGlosses.some(g => g.toLowerCase().includes('zxqvwk')))
})
