const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const load = require('../scripts/loadTypeScript.cjs')

const catalog = load('src/services/signs/signCatalog.ts')
const { textToGlosses, glossLabels } = load('src/services/signs/textToGlosses.ts')
const { FILIPINO } = load('src/services/speech/signSpeech.ts')
const show = text => textToGlosses(text).map(t => t.kind === 'sign' ? t.label : `[${t.text}]`).join(' ')

test('the catalog matches the avatar GLB: 100 live signs, PARENTS, 12 pronouns and A-Z', () => {
  assert.equal(catalog.LIVE_SIGN_LABELS.length, 100)
  assert.equal(catalog.AVATAR_SIGN_LABELS.length, 113)
  assert.equal(new Set(catalog.AVATAR_SIGN_LABELS).size, 113)
  assert.equal(catalog.AVATAR_CLIP_LABELS.length, 139)
  assert.equal(new Set(catalog.AVATAR_CLIP_LABELS).size, 139)
  assert.ok(catalog.ALPHABET_LABELS.every(catalog.isLetterLabel))
  assert.ok(!catalog.AVATAR_SIGN_LABELS.some(catalog.isLetterLabel), 'no sign label looks like a letter')
  const glb = '../blender/export/signsync_avatar.glb'
  if (fs.existsSync(glb)) {
    const bytes = fs.readFileSync(glb)
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString())
    const animations = json.animations.map(a => a.name.replace(/^sign_/, ''))
    assert.deepEqual([...catalog.AVATAR_SIGN_LABELS].sort(), animations.filter(a => !catalog.isLetterLabel(a)).sort())
    // The Blender export may be older than the letter clips (blender/ is committed by its own lane);
    // the synced manifest test (avatarSync.test.cjs) requires all 26.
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
})

test('speech becomes signs, longest phrase first, in English and Filipino, in FSL order', () => {
  assert.equal(show('Hello, thank you! Where is the school?'), 'HELLO THANK_YOU SCHOOL WHERE')
  assert.equal(show('Good morning po, salamat'), 'GOOD_MORNING THANK_YOU')
  assert.equal(show("I don't understand, can you help me?"), 'IX-1 DONT_UNDERSTAND CAN IX-2 HELP IX-1')
  assert.equal(show('My mother is sick today'), 'TODAY POSS-1 MOTHER SICK')
  assert.equal(show('Nasaan ang paaralan?'), 'SCHOOL WHERE')
  assert.equal(show('I have 3 friends'), 'IX-1 HAVE THREE FRIEND')
})

test('words without a sign are kept as words, never guessed', () => {
  const tokens = textToGlosses('appointment tomorrow')
  assert.deepEqual(JSON.parse(JSON.stringify(tokens)), [{ kind: 'sign', label: 'TOMORROW', source: 'tomorrow' }, { kind: 'word', text: 'appointment' }])
  assert.deepEqual([...glossLabels(tokens)], ['TOMORROW'])
  assert.equal(textToGlosses('  ...  ').length, 0)
})

test('numbers, times, dates and money give number signs, digit by digit above ten, zero fingerspelled (plan E5)', () => {
  assert.equal(show("Come at 3 o'clock."), 'COME THREE [oclock]')
  assert.equal(show('See you tomorrow at 9.'), 'TOMORROW [SEE] IX-2 NINE')
  assert.equal(show('Go to room 204.'), 'GO ROOM TWO [O] FOUR')
  assert.equal(show('It costs ₱50.'), '[it] [costs] FIVE [O] MONEY')
  assert.equal(show('It costs 1,500 pesos.'), '[it] [costs] ONE FIVE [O] [O] MONEY')
  assert.equal(show('Magbayad ka ng 20 piso.'), '[magbayad] IX-2 TWO [O] MONEY')
  assert.equal(show('The class is at 10:30.'), '[class] TEN THREE [O]')
  assert.equal(show('Today is December 19.'), 'TODAY [DECEMBER] ONE NINE')
  assert.equal(show('I want 10.'), 'IX-1 WANT TEN', 'one to ten keep their own signs')
  const zero = textToGlosses('room 204').find(t => t.kind === 'fingerspell')
  assert.deepEqual(JSON.parse(JSON.stringify(zero)), { kind: 'fingerspell', text: 'O' })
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
