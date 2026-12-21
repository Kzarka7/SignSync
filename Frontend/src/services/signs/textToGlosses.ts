import { FILIPINO } from '../nlp/signWords'
import { NEGATIVE_FORM, SIGN_LEXICON, isQuestionSign, isTimeSign } from '../nlp/signLexicon'
import { englishLemmas, expandContractions, filipinoLemmas, withoutLigature } from '../nlp/morphology'
import { AVATAR_SIGN_LABELS, hasAvatarSign } from './signCatalog'
import { isNumberCompound, readNumberWords } from './numberWords'

// Speech/text -> FSL sign glosses for the avatar (speech -> sign direction).
//
// NLP pipeline, per clause (split at . , ! ? ;):
//   1. tokenize and expand contractions ("don't" -> "do not"); number words become digits
//      ("forty two", "labindalawa", "alas siyete y medya" -> 42, 12, 7 30; numberWords.ts)
//   2. match phrases longest first ("good morning" is one sign), trying
//      English and Filipino base forms when the word itself is unknown
//      (eating -> EAT, went -> GO, friends -> FRIEND, kumain -> EAT)
//   3. negation: "not know" -> DONT_KNOW, "can not" -> CANT, "not fine" ->
//      NOT_FINE; other negated clauses get a clause-final NO
//   4. names (capitalized mid-sentence, or right after NAME) and short words
//      with no sign (up to 4 letters, or an acronym such as SSS) are marked
//      for fingerspelling (plan E4); other words with no sign are kept, never
//      guessed; function words FSL does not sign on their own are dropped
//   5. reorder into FSL order: greetings first, then time signs, then the
//      rest, then NO, then the WH-question sign, then PLEASE
// The ordering rules are drafts for review by fluent Deaf FSL signers.

export type GlossToken =
  | { kind: 'sign'; label: string; source: string }
  | { kind: 'word'; text: string }
  | { kind: 'fingerspell'; text: string }

const MAX_PHRASE_WORDS = 4

// Extra English/Filipino ways to say a sign, beyond the label itself and FILIPINO.
const SYNONYMS: Record<string, string[]> = {
  HELLO: ['hi', 'hey', 'kumusta', 'kamusta'],
  THANK_YOU: ['thanks', 'thank you very much', 'salamat po', 'maraming salamat'],
  PLEASE: ['paki', 'pakiusap'],
  SORRY: ['im sorry', 'i am sorry', 'pasensya', 'pasensiya', 'patawad'],
  WELCOME: ['youre welcome', 'you are welcome', 'walang anuman'],
  YES: ['yeah', 'yep', 'oo', 'opo', 'oho'],
  NO: ['nope'],
  FINE: ['ok', 'okay', 'alright', 'all right'],
  NOT_FINE: ['not okay', 'not ok', 'not fine'],
  DONT_KNOW: ['dont know', 'do not know'],
  DONT_UNDERSTAND: ['dont understand', 'do not understand'],
  CANT: ['cant', 'cannot', 'can not'],
  MOTHER: ['mom', 'mommy', 'mama', 'nanay', 'inay'],
  FATHER: ['dad', 'daddy', 'papa', 'tatay', 'itay'],
  PARENTS: ['magulang'],
  GRANDMOTHER: ['grandma', 'lola'],
  GRANDFATHER: ['grandpa', 'lolo'],
  HARD_OF_HEARING: ['hard of hearing'],
  WAVE_GREETING: ['wave'],
  HELP: ['tulong', 'tulungan', 'maitutulong', 'assist', 'assistance'],
  HAVE: ['may'],
  LEARN: ['aral', 'study', 'tuto'],
  STAY: ['nanatili', 'nananatili', 'mananatili', 'tira'],
  UNDERSTAND: ['naintindihan', 'intindi', 'maintindihan'],
  SCHOOL: ['eskwela', 'eskuwela', 'eskwelahan'],
  WHERE: ['nasaan', 'saan'],
  WHAT: ['ano'],
  WATER: ['tubig'],
  SIGN: ['sign language', 'fsl', 'filipino sign language', 'wikang senyas'],
  ROOM: ['kwarto', 'kuwarto', 'silid'],
  PERSON: ['people'],
  'IX-1': ['i', 'me', 'ako', 'akin'],
  'IX-2': ['you', 'ikaw', 'ka'],
  'IX-3': ['he', 'she', 'him', 'siya'],
  'IX-1pl': ['we', 'us', 'tayo', 'kami'],
  'IX-2pl': ['you all', 'kayo'],
  'IX-3pl': ['they', 'them', 'sila'],
  'POSS-1': ['my', 'mine', 'ko', 'aking'],
  'POSS-2': ['your', 'yours', 'mo', 'iyong'],
  'POSS-3': ['his', 'her', 'hers', 'its', 'niya', 'kanya', 'kaniya'],
  'POSS-1pl': ['our', 'ours', 'natin', 'namin'],
  'POSS-2pl': ['ninyo', 'inyo'],
  'POSS-3pl': ['their', 'theirs', 'nila'],
  ONE: ['1'], THREE: ['3'], FOUR: ['4'], FIVE: ['5'],
  SIX: ['6'], SEVEN: ['7'], EIGHT: ['8'], NINE: ['9'], TEN: ['10'],
  // "₱50" is rewritten to "50 pesos" first (numbersAsWords); there is no PESO sign.
  MONEY: ['peso', 'pesos', 'piso', 'php', 'pay', 'fee', 'fees', 'cost', 'bayad', 'magbayad'],
  // Plan E4 follow-up (2026-12-21): common reply words given a sign the avatar already has. Each either means the
  // same, or its Filipino word already gave that sign (masakit -> SICK, ibaba -> DOWN, ngayon -> TODAY,
  // pagkain -> EAT, "dalawang beses" -> TWO). "1 moment": "one" is read as 1 before phrases are matched.
  AGAIN: ['repeat'],
  DRINK: ['inumin'],
  FAST: ['quick', 'quickly', 'hurry', 'bilisan'],
  WRONG: ['mistake', 'incorrect'],
  WAIT: ['moment', '1 moment', 'hold on', 'sandali', 'teka'],
  GO: ['leave', 'umalis', 'alis'],
  EAT: ['food'],
  SICK: ['ill', 'sakit', 'hurt', 'hurts', 'pain', 'fever', 'lagnat', 'headache'],
  DOWN: ['under', 'below'],
  UP: ['above'],
  TODAY: ['now', 'right now'],
  TWO: ['2', 'twice'],
}

// Numbers above ten have no sign of their own: they are signed digit by digit ("room 204" -> TWO O FOUR).
// Zero has no number sign either and is fingerspelled O, the FSL zero handshape (plan E5).
const DIGIT_SIGNS = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE']
function digitGlosses(number: string): GlossToken[] {
  return [...number].map(digit => digit === '0'
    ? { kind: 'fingerspell', text: 'O' }
    : { kind: 'sign', label: DIGIT_SIGNS[Number(digit)], source: number })
}

// Before clauses are split: "1,000" keeps its comma out of the clause split, "₱50" becomes "50 pesos",
// and a time "10:30" becomes "10 30" (hour, then minutes).
function numbersAsWords(text: string) {
  return text.replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/₱\s*(\d+)/g, '$1 pesos')
    .replace(/\b(\d{1,2}):(\d{2})\b/g, '$1 $2')
}

// Not signed on their own in FSL glossing; dropped rather than shown as missing.
const SKIPPED = new Set(['a', 'an', 'the', 'is', 'are', 'am', 'was', 'were', 'be', 'been', 'being', 'to', 'of',
  'do', 'does', 'did', 'will', 'would', 'shall', 'for', 'at', 'in', 'on', 'into', 'by', 'very', 'so', 'just',
  'really', 'um', 'uh', 'and', 'ang', 'ng', 'sa', 'na', 'ay', 'po', 'ba', 'nga', 'naman', 'si', 'ni', 'kay', 'mga',
  'at', 'nang', 'din', 'rin', 'lang', 'lamang', 'yung',
  // "3 o'clock": the number carries the time.
  'oclock'])
// Plan E4 (owner, 2026-12-20): fingerspell names and short words with no sign; skip the rest.
// Short: up to SHORT_WORD_LETTERS letters ("bus", "fee", "taxi"), or an acronym in capitals ("SSS", "ID").
export const SHORT_WORD_LETTERS = 4
const ACRONYM_LETTERS = 5
// Short words that are grammar, not content: never fingerspelled, kept as words with no sign.
const NOT_SPELLED = new Set(['it', 'its', 'or', 'but', 'if', 'then', 'than', 'that', 'this', 'these', 'those', 'with', 'from',
  'as', 'up', 'off', 'out', 'over', 'into', 'onto', 'upon', 'here', 'there', 'when', 'also', 'too', 'yet', 'all', 'any',
  'some', 'each', 'such', 'only', 'own', 'same', 'has', 'had', 'have', 'can', 'may', 'must', 'let', 'get', 'got', 'make',
  'made', 'take', 'took', 'put', 'give', 'gave', 'keep', 'kept', 'say', 'said', 'tell', 'told', 'use', 'used', 'try',
  'he', 'she', 'his', 'her', 'him', 'it', 'we', 'us', 'our', 'they', 'them', 'me', 'my', 'you', 'your', 'one', 'ones',
  'oh', 'ah', 'hm', 'hmm', 'okay',
  'pa', 'ito', 'iyan', 'iyon', 'yan', 'yon', 'dito', 'diyan', 'doon', 'kung', 'pero', 'o', 'kasi', 'para', 'daw', 'raw',
  'eh', 'ha', 'oo', 'opo', 'ka', 'ko', 'mo', 'ako', 'kami', 'kayo', 'sila', 'siya', 'tayo', 'nila', 'niya', 'iyo', 'ano',
  'yun', 'yung', 'ung', 'nung', 'noon', 'kapag', 'pag', 'man', 'pala', 'ba', 'muna', 'lagi', 'nasa', 'may', 'mayroon'])
const isShortWord = (word: Word) => {
  if (!/^\p{L}+$/u.test(word.lower) || NOT_SPELLED.has(word.lower)) return false
  const letters = [...word.lower].length
  return letters <= SHORT_WORD_LETTERS || (letters >= 2 && letters <= ACRONYM_LETTERS && /^\p{Lu}+$/u.test(word.raw))
}

const NEGATORS = new Set(['not', 'never', 'hindi', 'di', 'huwag', 'wag'])
// Filipino words that mean "not want" / "there is none".
const NEGATED_WORDS: Readonly<Record<string, string>> = { ayaw: 'gusto', wala: 'may', walang: 'may' }
// Filipino pronouns: after a predicate they are its actor, not a possessive
// ("gusto ko" = I want, but "nanay ko" = my mother).
const FILIPINO_ACTOR = new Set(['ako', 'ka', 'ikaw', 'siya', 'tayo', 'kami', 'kayo', 'sila',
  'ko', 'mo', 'niya', 'natin', 'namin', 'ninyo', 'nila'])
const FILIPINO_NG = new Set(['ko', 'mo', 'niya', 'natin', 'namin', 'ninyo', 'nila'])

export function normalizeWords(text: string): string[] {
  return text.toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

function buildLexicon(): Map<string, string> {
  const lexicon = new Map<string, string>()
  const add = (phrase: string, label: string) => {
    const key = normalizeWords(phrase).join(' ')
    if (key && !lexicon.has(key)) lexicon.set(key, label)
  }
  for (const label of AVATAR_SIGN_LABELS) {
    for (const synonym of SYNONYMS[label] ?? []) add(synonym, label)
    if (!/^(IX|POSS)-/.test(label)) add(label.replace(/_/g, ' '), label)
  }
  for (const [label, filipino] of Object.entries(FILIPINO)) if (hasAvatarSign(label)) add(filipino, label)
  return lexicon
}

const LEXICON = buildLexicon()

interface Word { lower: string; raw: string; sentenceStart: boolean }

// Clauses of words. Contractions are expanded; the raw form is kept for name detection.
function clausesOf(text: string): Word[][] {
  const clauses: Word[][] = []
  let sentenceStart = true
  for (const piece of numbersAsWords(text).split(/([.!?;,\n]+)/)) {
    if (/^[.!?;,\n]+$/.test(piece)) {
      if (/[.!?\n]/.test(piece)) sentenceStart = true
      continue
    }
    const words: Word[] = []
    for (const token of piece.split(/\s+/)) {
      const raw = token.replace(/[^\p{L}\p{N}'’-]/gu, '')
      if (!raw) continue
      for (const part of expandContractions(raw)) {
        const lower = part.replace(/[^\p{L}\p{N}-]/gu, '')
        // "forty-two", "labing-isa", "ika-15": split so their number words read one by one.
        for (const piece of isNumberCompound(lower) ? lower.split('-').filter(Boolean) : [lower]) {
          if (piece) words.push({ lower: piece, raw, sentenceStart })
          sentenceStart = false
        }
      }
    }
    if (words.length) clauses.push(numberWordsAsDigits(words))
  }
  return clauses
}

// Number words become digits ("room twelve" -> room 12), so they get the digit signs of plan E5.
function numberWordsAsDigits(words: Word[]): Word[] {
  const spans = readNumberWords(words.map(word => word.lower))
  if (!spans.length) return words
  const result: Word[] = []
  let at = 0
  for (const span of spans) {
    result.push(...words.slice(at, span.start))
    const raw = words.slice(span.start, span.end).map(word => word.lower).join(' ')
    span.numbers.forEach((number, i) => result.push({ lower: number, raw, sentenceStart: i === 0 && words[span.start].sentenceStart }))
    at = span.end
  }
  return [...result, ...words.slice(at)]
}

function lookupWord(word: string): string | undefined {
  const direct = LEXICON.get(word) ?? LEXICON.get(withoutLigature(word))
  if (direct) return direct
  for (const lemma of [...englishLemmas(word), ...filipinoLemmas(word)]) {
    const label = LEXICON.get(lemma)
    if (label) return label
  }
  return undefined
}

const looksLikeName = (word: Word | undefined) => !!word && /^\p{Lu}\p{Ll}+$/u.test(word.raw) && word.raw !== 'I'
const NAME_JOINERS = new Set(['and', 'at', '&'])
// A capitalized word opening a sentence is a name only when a name follows it, directly or after
// "and"/"at" ("Maria and Jose came", "Maria Santos is here"); so "Please", "Take" and "Thank" stay words.
const isName = (words: Word[], at: number) => {
  const word = words[at]
  if (!looksLikeName(word)) return false
  if (!word.sentenceStart) return true
  if (NOT_SPELLED.has(word.lower) || SKIPPED.has(word.lower)) return false
  const next = words[at + 1]
  if (next && NAME_JOINERS.has(next.lower)) return looksLikeName(words[at + 2])
  return looksLikeName(next)
}
const posOf = (label: string) => SIGN_LEXICON[label]?.pos
const isPredicate = (label: string) => ['verb', 'adj', 'modal'].includes(posOf(label) ?? '') || label in { DONT_KNOW: 1, DONT_UNDERSTAND: 1, CANT: 1, NOT_FINE: 1 }

function clauseToGlosses(words: Word[]): GlossToken[] {
  const tokens: GlossToken[] = []
  let negPending = false
  let clauseNegated = false
  let afterName = false
  const lastSign = () => [...tokens].reverse().find((t): t is Extract<GlossToken, { kind: 'sign' }> => t.kind === 'sign')

  for (let i = 0; i < words.length;) {
    const lower = words[i].lower
    if (NEGATORS.has(lower)) { negPending = true; i++; continue }
    const negatedWord = NEGATED_WORDS[lower]
    let label: string | undefined
    let size = 1
    if (negatedWord) {
      negPending = true
      label = LEXICON.get(negatedWord)
    } else {
      for (size = Math.min(MAX_PHRASE_WORDS, words.length - i); size >= 1; size--) {
        const phrase = words.slice(i, i + size).map(w => w.lower).join(' ')
        // Function words never go through lemmatization ("is" must not become "i").
        label = size > 1 ? LEXICON.get(phrase) : SKIPPED.has(phrase) ? undefined : lookupWord(phrase)
        if (label) break
      }
      size = Math.max(size, 1)
    }
    const source = words.slice(i, i + size).map(w => w.lower).join(' ')
    i += size

    if (!label) {
      if (SKIPPED.has(lower)) continue
      if (/^\d+$/.test(lower)) { tokens.push(...digitGlosses(lower)); afterName = false; continue }
      if (((afterName || isName(words, i - 1)) && /^\p{L}+$/u.test(lower)) || (size === 1 && isShortWord(words[i - 1]))) tokens.push({ kind: 'fingerspell', text: lower.toUpperCase() })
      else tokens.push({ kind: 'word', text: lower })
      afterName = false
      continue
    }

    // Filipino ng-pronoun after anything but a noun is the actor: "gusto ko" -> IX-1.
    if (label.startsWith('POSS-') && FILIPINO_NG.has(withoutLigature(source)) && posOf(lastSign()?.label ?? '') !== 'noun') {
      label = label.replace('POSS-', 'IX-')
    }
    if (negPending) {
      if (NEGATIVE_FORM[label]) { label = NEGATIVE_FORM[label]; negPending = false }
      else if (isPredicate(label) || posOf(label) === 'noun') { clauseNegated = true; negPending = false }
    }
    tokens.push({ kind: 'sign', label, source })
    afterName = label === 'NAME'
  }
  // "It costs ₱50" / "magbayad ng 20 piso": the price already signs MONEY, so the pay word's MONEY goes.
  const money = tokens.filter(t => t.kind === 'sign' && t.label === 'MONEY')
  const kept = money.length > 1 ? tokens.filter(t => !money.slice(0, -1).includes(t)) : tokens
  return fslOrder(kept, negPending || clauseNegated)
}

function fslOrder(tokens: GlossToken[], negated: boolean): GlossToken[] {
  const isSign = (token: GlossToken, test: (label: string) => boolean) => token.kind === 'sign' && test(token.label)
  let lead = 0
  while (lead < tokens.length && isSign(tokens[lead], label => posOf(label) === 'interj')) lead++
  const body = tokens.slice(lead)
  const time = body.filter(t => isSign(t, isTimeSign))
  const wh = body.filter(t => isSign(t, isQuestionSign))
  const please = body.filter(t => isSign(t, label => label === 'PLEASE'))
  const rest = body.filter(t => !time.includes(t) && !wh.includes(t) && !please.includes(t))

  for (let i = 1; i < rest.length; i++) {
    const previous = rest[i - 1], current = rest[i]
    if (current.kind !== 'sign' || previous.kind !== 'sign' || !FILIPINO_ACTOR.has(withoutLigature(current.source))) continue
    // Filipino puts the pronoun after the predicate ("pagod ako"); FSL signs it first.
    if (current.label.startsWith('IX-') && isPredicate(previous.label)) [rest[i - 1], rest[i]] = [current, previous]
    // "nanay ko" -> POSS-1 MOTHER.
    else if (current.label.startsWith('POSS-') && posOf(previous.label) === 'noun') [rest[i - 1], rest[i]] = [current, previous]
  }
  const no: GlossToken[] = negated ? [{ kind: 'sign', label: 'NO', source: 'not' }] : []
  return [...tokens.slice(0, lead), ...time, ...rest, ...no, ...wh, ...please]
}

export function textToGlosses(text: string): GlossToken[] {
  return clausesOf(text).flatMap(clauseToGlosses)
}

export const glossLabels = (tokens: GlossToken[]) =>
  tokens.flatMap(token => token.kind === 'sign' ? [token.label] : [])

// What a saved speech or phrase message records about its signing (plan F3): the avatar's signs in order, with
// fingerspelled words as fs-NAME, and the words with no sign.
export function avatarRecord(text: string): { avatarGlosses: string[]; unsignedWords: string[] } {
  const tokens = textToGlosses(text)
  return {
    avatarGlosses: tokens.flatMap(token => token.kind === 'sign' ? [token.label] : token.kind === 'fingerspell' ? [`fs-${token.text}`] : []),
    unsignedWords: tokens.flatMap(token => token.kind === 'word' ? [token.text] : []),
  }
}
