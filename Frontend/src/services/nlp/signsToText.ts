import { NEGATIVE_SIGNS, SIGN_LEXICON, SPELLED_LEXICON, type SignInfo, type Tense } from './signLexicon'
import { filipinoLink } from './morphology'
import { isSpelled, spelledWord, SPELLED_PREFIX } from './signWords'

// Sign -> text: turns a run of recognized FSL signs into grammatical
// English or Filipino sentences.
//
//   1. segment: greetings/thanks/yes become their own sentences; a WH sign
//      followed by more signs, or a new pronoun starting a second
//      predicate, starts a new clause
//   2. parse each clause into roles: time, WH, negation, subject, verb,
//      second verb (WANT GO), describing words, object, WITH-phrase
//   3. no subject is added: a statement without one is said without one
//      ("TIRED" -> "Tired."), action verbs alone are commands ("STOP" ->
//      "Stop."), a question word alone is itself ("HOW" -> "How?")
//   4. generate: English agreement, tense from the time sign, do-support
//      and inversion in questions, articles; Filipino aspect, ang/ng/sa
//      markers, pronoun placement and ligatures
//
// Returns null when a run does not fit these patterns, so callers can fall
// back to a word-for-word reading. Rules and wording are drafts for review
// by fluent Deaf FSL signers and native speakers.

export type NlpLanguage = 'en' | 'fil'

interface NounPhrase {
  pron?: string    // IX-* label
  noun?: string    // noun label
  poss?: string    // POSS-* label
  count?: number
  ident?: number[] // numbers naming an identifier noun: NUMBER TWO -> [2]
}

interface Clause {
  time?: string
  wh?: string
  neg: boolean
  please: boolean
  maybe: boolean
  subject?: NounPhrase
  modal: boolean
  verb?: string
  verb2?: string
  adjs: string[]
  predicate?: NounPhrase
  object?: NounPhrase
  extra?: { prep: string; np: NounPhrase }
  adverbs: string[]
  imperative: boolean
  addressed?: boolean // a command with the signed IX-2 ("IX-2 HELP IX-1 PLEASE")
  yesNo?: boolean     // CAN IX-1 HELP IX-2: the modal signed before the subject asks ("Can I help you?")
}

type Info<P extends SignInfo['pos']> = Extract<SignInfo, { pos: P }>
// A fingerspelled word (FS:VIC) is a proper noun: "Vic" in both languages; a known word (FS:OK) has its own facts.
function spelledInfo(label: string): SignInfo {
  const known = SPELLED_LEXICON[label.slice(SPELLED_PREFIX.length).toUpperCase()]
  if (known) return known
  const word = spelledWord(label)
  return { pos: 'noun', en: word, plural: word, fil: word, proper: true }
}
const info = (label: string): SignInfo | undefined => isSpelled(label) ? spelledInfo(label) : SIGN_LEXICON[label]
const pos = (label: string) => info(label)?.pos
const as = <P extends SignInfo['pos']>(label: string, _p: P) => info(label) as Info<P>

const SILENT = new Set(['REST', 'IDLE', 'IDLE_MOVEMENT'])
const PERSON_NOUNS = new Set(['BOY', 'GIRL', 'PERSON', 'FRIEND', 'STUDENT', 'TEACHER', 'FAMILY', 'MOTHER', 'FATHER',
  'GRANDMOTHER', 'GRANDFATHER', 'PARENTS', 'GRANDPARENTS'])
// A place is where someone goes, comes or stays, never the one who does it.
const PLACE_NOUNS = new Set(['SCHOOL', 'ROOM'])
const PLACE_VERBS = new Set(['GO', 'COME', 'STAY'])
const COMMAND_VERBS = new Set(['COME', 'GO', 'WAIT', 'STOP', 'STAY', 'HELP', 'EAT', 'DRINK', 'LEARN'])

// ---------- 1. segmentation ----------

type Segment = { interj: string } | { clause: string[] }

function segment(labels: readonly string[]): Segment[] | null {
  const segments: Segment[] = []
  let current: string[] = []
  const close = () => { if (current.length) segments.push({ clause: current }); current = [] }
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i]
    const base = NEGATIVE_SIGNS[label] ?? label
    if (!info(base)) return null
    if (pos(label) === 'interj') { close(); segments.push({ interj: label }); continue }
    // A bare NO before any content is an answer: "No."
    if (label === 'NO' && !current.length && (i === labels.length - 1 || pos(labels[i + 1]) === 'interj' || labels[i + 1] === 'NO')) {
      segments.push({ interj: 'NO' }); continue
    }
    current.push(label)
    // WH-final question followed by more signs: the question ends here.
    if (pos(label) === 'wh' && current.length > 1 && i < labels.length - 1 && pos(labels[i + 1]) !== 'please') close()
    // A new pronoun followed by a predicate, after a complete predicate, starts a new clause.
    const next = labels[i + 1], after = labels[i + 2]
    if (next && pos(next) === 'pron' && after && isPredicateLabel(after) && hasPredicate(current) && !endsWithControl(current)) close()
  }
  close()
  return segments
}

const isPredicateLabel = (label: string) => ['verb', 'adj', 'modal'].includes(pos(NEGATIVE_SIGNS[label] ?? label) ?? '')
const hasPredicate = (labels: string[]) => labels.some(isPredicateLabel)
const endsWithControl = (labels: string[]) => {
  const last = [...labels].reverse().find(isPredicateLabel)
  const base = last && (NEGATIVE_SIGNS[last] ?? last)
  return !!base && (pos(base) === 'modal' || (pos(base) === 'verb' && !!as(base, 'verb').control))
}

// ---------- 2. parsing ----------

function parseClause(signed: readonly string[]): Clause | null {
  // FSL pronoun copy (owner 2026-12-15 Q3): the subject's pointing sign repeated at the end of the clause is the same
  // person, said once: IX-1 DRINK IX-1 -> "I am drinking." (not "I am drinking me.").
  const last = signed[signed.length - 1], firstPredicate = signed.findIndex(isPredicateLabel)
  const raw = signed.length >= 3 && pos(last) === 'pron' && firstPredicate > 0 && firstPredicate < signed.length - 1
    && signed.slice(0, firstPredicate).filter(label => pos(label) === 'pron')[0] === last ? signed.slice(0, -1) : signed
  const clause: Clause = { neg: false, please: false, maybe: false, modal: false, adjs: [], adverbs: [], imperative: false }
  const phrases: { np: NounPhrase; afterPredicate: boolean; beforeVerb: boolean; prep?: string }[] = []
  let np: NounPhrase | null = null
  let pendingPrep: string | undefined
  let predicateSeen = false

  const flush = () => {
    if (!np) return
    if (pendingPrep) { clause.extra = { prep: pendingPrep, np }; pendingPrep = undefined }
    else phrases.push({ np, afterPredicate: predicateSeen, beforeVerb: !clause.verb && !clause.verb2 })
    np = null
  }

  let previous: string | undefined
  for (const original of raw) {
    let label = original
    if (NEGATIVE_SIGNS[label]) { clause.neg = true; label = NEGATIVE_SIGNS[label] }
    const entry = info(label)
    if (!entry) return null
    const prior = previous
    previous = label
    // A pointing sign right before NAME owns it: "IX-2 NAME WHAT" -> "What is your name?".
    if (label === 'NAME' && prior && pos(prior) === 'pron' && !np && !pendingPrep
      && phrases.length && phrases[phrases.length - 1].np.pron === prior) {
      phrases.pop()
      np = { poss: prior.replace('IX-', 'POSS-'), noun: 'NAME' }
      continue
    }
    switch (entry.pos) {
      case 'time': if (clause.time) return null; clause.time = label; break
      case 'wh': if (clause.wh) return null; clause.wh = label; break
      case 'neg': clause.neg = true; break
      case 'please': clause.please = true; break
      case 'adv': if (entry.front) clause.maybe = true; else clause.adverbs.push(label); break
      case 'dir': clause.adverbs.push(label); break
      case 'prep': flush(); if (clause.extra) return null; pendingPrep = label; break
      case 'pron':
        flush(); np = { pron: label }; flush(); break
      case 'poss':
        if (np?.poss || np?.pron) flush()
        if (np?.noun) { np.poss = label; flush() } else { np ??= {}; np.poss = label }
        break
      case 'number':
        // NUMBER TWO / ROOM TWO FIVE name one thing ("number two", "room 25"); other nouns are counted.
        if (np?.noun && np.count === undefined && (np.ident || (info(np.noun) as Info<'noun'>).identifier)) {
          (np.ident ??= []).push(entry.value); break
        }
        if (np?.noun && np.count === undefined) { np.count = entry.value; break }
        flush(); np = { count: entry.value }; break
      case 'noun':
        if (np?.noun) flush()
        np ??= {}; np.noun = label; break
      case 'modal':
        flush(); if (clause.modal || clause.verb) return null; clause.modal = true; predicateSeen = true; break
      case 'verb':
        flush()
        if (!clause.verb && !clause.modal) clause.verb = label
        else if (!clause.verb2 && (clause.modal || (clause.verb && as(clause.verb, 'verb').control))) clause.verb2 = label
        else if (clause.modal && !clause.verb && !clause.verb2) clause.verb2 = label
        else return null
        predicateSeen = true
        break
      case 'adj':
        // FAST/SLOW after a verb describe the action.
        if ((clause.verb || clause.verb2) && entry.enAdverb) { clause.adverbs.push(label); break }
        flush(); clause.adjs.push(label); predicateSeen = true; break
      default: return null
    }
  }
  flush()
  if (pendingPrep) return null
  // A bare possessive ("POSS-1" alone) or bare number is not handled.
  if (phrases.some(p => !p.np.pron && !p.np.noun && p.np.count === undefined)) return null

  // NEED/WANT + HELP with nothing after it: "I need help".
  if (clause.verb && as(clause.verb, 'verb').control && clause.verb2 === 'HELP' && !phrases.some(p => p.afterPredicate)) {
    clause.verb2 = undefined
    phrases.push({ np: { noun: 'HELP_NOUN' }, afterPredicate: true, beforeVerb: false })
  }

  const before = phrases.filter(p => !p.afterPredicate).map(p => p.np)
  const after = phrases.filter(p => p.afterPredicate).map(p => p.np)
  const hasVerb = !!(clause.verb || clause.modal)
  // A describing word next to a verb has no place in these patterns ("IX-1 WANT TIRED"):
  // leave it word for word rather than drop the word.
  if (hasVerb && clause.adjs.length) return null

  if (hasVerb) {
    // HOW CAN IX-1 HELP IX-2: a pointing sign signed between the modal and its verb is the subject (owner 2026-12-15).
    if (!before.length && clause.modal && (clause.verb || clause.verb2)) {
      const between = phrases.find(p => p.afterPredicate && p.beforeVerb && p.np.pron)
      if (between) {
        before.push(between.np); after.splice(after.indexOf(between.np), 1)
        // Modal first with no question word: a yes/no question, as in English word order (owner 2026-12-15).
        if (!clause.wh) clause.yesNo = true
      }
    }
    // Subject: a pointing sign before the verb if there is one, else the first phrase before it that can do the action.
    // TOMORROW SCHOOL GO: the school is where, not who, and no one was signed: "Go to school tomorrow."
    const action = clause.verb2 ?? clause.verb
    const canAct = (p: NounPhrase) => !(action && PLACE_VERBS.has(action) && p.noun && PLACE_NOUNS.has(p.noun))
    const pointed = before.findIndex(p => p.pron)
    const subjectIndex = pointed >= 0 ? pointed : before.findIndex(canAct)
    if (subjectIndex >= 0) clause.subject = before.splice(subjectIndex, 1)[0]
    const objects = [...before, ...after]   // a phrase left before the verb is a topicalized object or place
    if (objects.length > 1) return null
    clause.object = objects[0]
  } else if (clause.adjs.length) {
    const all = [...before, ...after]
    if (all.length > 1) return null
    clause.subject = all[0]
  } else {
    const all = [...before, ...after]
    if (all.length > 2) return null
    clause.subject = all[0]
    clause.predicate = all[1]
    if (!clause.subject && !clause.wh && !clause.time) return null
    // A fingerspelled name after NAME or a pointing sign: "My name is Vic", "I am Vic".
    const naming = !!clause.predicate?.noun && isSpelled(clause.predicate.noun)
      && (clause.subject?.noun === 'NAME' || !!clause.subject?.pron)
    // "X is a Y" only with a pointed or owned subject (IX-1 TEACHER, POSS-1 FATHER TEACHER);
    // two bare nouns (FAMILY FRIEND) may be a compound, so leave them word for word.
    if (clause.predicate && !naming && !clause.wh && !clause.subject?.pron && !clause.subject?.poss) return null
    // ...and only for people: "I am a teacher", not "We are a school".
    if (clause.predicate && !naming && (!clause.predicate.noun || !PERSON_NOUNS.has(clause.predicate.noun))) return null
  }

  // No subject is ever added: the sentence says only what was signed (owner rule, 2026-12-14).
  if (!clause.subject) {
    if (clause.wh) {
      // A question word alone reads as itself ("HOW" -> "How?"). WHO with a predicate asks about the
      // subject ("Who wants water?"); any other question with a predicate but no signed subject
      // ("WANT WHAT") is said word for word.
      if ((hasVerb || clause.adjs.length) && clause.wh !== 'WHO') return null
    } else if (hasVerb || clause.adjs.length) {
      // Action verbs alone are commands ("STOP" -> "Stop."); the rest read without a subject ("TIRED" -> "Tired.").
      const action = clause.verb && COMMAND_VERBS.has(clause.verb) && !clause.modal
      if (clause.please || (action && !clause.time)) clause.imperative = true
    }
  } else if (clause.please && clause.subject.pron === 'IX-2' && !clause.wh && (hasVerb || clause.adjs.length)) {
    // "YOU HELP ME PLEASE" is a polite request: "Please help me." The signer pointed at the other person,
    // so Filipino may say it to them ("tulungan mo ako").
    clause.imperative = true
    clause.addressed = true
    clause.subject = undefined
  }
  if (clause.wh === 'WHICH' && (hasVerb || clause.adjs.length || !clause.subject?.noun)) return null
  // WHERE asks for the place a movement goes to, so it cannot also name it ("IX-2 GO STUDENT WHERE" is not "Where are
  // you going to the student?"): said word for word, which lets the decoder leave out a doubtful sign instead.
  if (clause.wh === 'WHERE' && clause.object && clause.verb && as(clause.verb, 'verb').prep) return null
  // A bare number is not what a question asks about ("HOW TEN" is not "How are ten?").
  if (clause.wh && clause.subject && !clause.subject.pron && !clause.subject.noun && !clause.subject.poss) return null
  // "WRONG WHAT" has no clear question reading.
  if (clause.wh === 'WHAT' && clause.adjs.length) return null
  return clause
}

// ---------- shared helpers ----------

interface Agreement { person: 1 | 2 | 3; plural: boolean }

function agreement(np: NounPhrase | undefined): Agreement {
  if (!np) return { person: 3, plural: false }
  if (np.pron) { const p = as(np.pron, 'pron'); return { person: p.person, plural: p.plural } }
  const noun = np.noun && np.noun !== 'HELP_NOUN' ? as(np.noun, 'noun') : undefined
  return { person: 3, plural: !!noun?.pluralOnly || (np.count ?? 1) > 1 }
}

// Set only while sentenceMeanings() asks for another reading of a sentence with no time sign.
let tenseReading: Tense | null = null

function tenseOf(clause: Clause): Tense {
  if (clause.time) { const t = as(clause.time, 'time').tense; if (t) return t }
  // The future reading only for an action ("Where will you go?"), not for being or having ("What will your name be?").
  if (tenseReading === 'future' && (!clause.verb || as(clause.verb, 'verb').stative || comingFrom(clause))) return 'present'
  if (tenseReading) return tenseReading
  return clause.wh === 'WHEN' && clause.verb && !as(clause.verb, 'verb').stative ? 'future' : 'present'
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function finish(words: (string | undefined | false)[], question: boolean) {
  const text = words.filter(Boolean).join(' ').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim()
  return text ? capitalize(text) + (question ? '?' : '.') : ''
}

// ---------- 3a. English ----------

const EN_SUBJECT: Record<string, string> = {
  'IX-1': 'I', 'IX-2': 'you', 'IX-3': 'he/she', 'IX-1pl': 'we', 'IX-2pl': 'you all', 'IX-3pl': 'they' }
const EN_OBJECT: Record<string, string> = {
  'IX-1': 'me', 'IX-2': 'you', 'IX-3': 'him/her', 'IX-1pl': 'us', 'IX-2pl': 'you all', 'IX-3pl': 'them' }
const EN_POSS: Record<string, string> = {
  'POSS-1': 'my', 'POSS-2': 'your', 'POSS-3': 'his/her', 'POSS-1pl': 'our', 'POSS-2pl': 'your', 'POSS-3pl': 'their' }

// 'bare': a noun said on its own ("BOY" -> "Boy."), with no article.
type NpRole = 'subject' | 'object' | 'predicate' | 'place' | 'bare'

function englishNp(np: NounPhrase, role: NpRole): string {
  if (np.pron) return role === 'subject' || role === 'bare' ? EN_SUBJECT[np.pron] : EN_OBJECT[np.pron]
  if (np.noun === 'HELP_NOUN') return 'help'
  const words: string[] = []
  const noun = np.noun ? as(np.noun, 'noun') : undefined
  const count = np.count
  if (np.poss) words.push(EN_POSS[np.poss])
  if (noun && np.ident) return [...words, noun.en, identifierText(np.ident, 'en')].join(' ')
  if (count !== undefined) words.push(as(numberLabel(count), 'number').en)
  if (noun) {
    const plural = noun.pluralOnly || (count ?? 1) > 1
    if (role !== 'bare' && !np.poss && count === undefined && !noun.mass && !noun.family && !noun.proper && !(role === 'place' && noun.place)) {
      words.push(plural || role === 'subject' || role === 'place' ? 'the' : /^[aeiou]/.test(noun.en) ? 'an' : 'a')
    }
    words.push(plural ? noun.plural : noun.en)
  }
  return words.join(' ')
}

function numberLabel(value: number) {
  return Object.keys(SIGN_LEXICON).find(label => pos(label) === 'number' && as(label, 'number').value === value)!
}

// One number is said as a word ("number two", "numero dalawa"); several are
// digits read together ("room 25").
function identifierText(values: readonly number[], language: NlpLanguage) {
  if (values.length > 1) return values.join('')
  const entry = as(numberLabel(values[0]), 'number')
  return language === 'fil' ? entry.fil : entry.en
}

function be(agr: Agreement, tense: Tense, neg: boolean): string[] {
  if (tense === 'future') return neg ? ["won't", 'be'] : ['will', 'be']
  const first = agr.person === 1 && !agr.plural
  const singular = !agr.plural && agr.person === 3
  if (tense === 'past') { const w = first || singular ? 'was' : 'were'; return [neg ? w + "n't" : w] }
  if (first) return neg ? ['am', 'not'] : ['am']
  return [singular ? (neg ? "isn't" : 'is') : (neg ? "aren't" : 'are')]
}

// Words after the verb: object, WITH-phrase, adverbs, time.
function englishTail(clause: Clause, verbLabel: string | undefined, skipObject = false): string[] {
  const words: string[] = []
  if (clause.object && !skipObject) {
    const v = verbLabel ? as(verbLabel, 'verb') : undefined
    const place = !!v?.prep
    if (v?.prep) words.push(v.prep)
    words.push(englishNp(clause.object, place ? 'place' : 'object'))
  }
  if (clause.extra) words.push(as(clause.extra.prep, 'prep').en, englishNp(clause.extra.np, 'object'))
  for (const adverb of clause.adverbs) {
    const entry = info(adverb)!
    words.push(entry.pos === 'adj' ? (entry.enAdverb ?? entry.en) : (entry as Info<'adv'> | Info<'dir'>).en)
  }
  if (clause.time) words.push(as(clause.time, 'time').en)
  return words
}

// The verb group split for questions: `aux` goes before the subject.
function englishVerbGroup(clause: Clause, agr: Agreement, tense: Tense): { aux: string[]; rest: string[] } {
  const neg = clause.neg
  const third = agr.person === 3 && !agr.plural
  const lastVerb = clause.verb2 ?? clause.verb
  const tail = englishTail(clause, lastVerb, false)

  if (clause.modal) {
    const after = clause.verb2 ? [as(clause.verb2, 'verb').en.base, ...tail] : tail
    if (tense === 'past') return { aux: [neg ? "couldn't" : 'could'], rest: after }
    if (tense === 'future') return { aux: [neg ? "won't" : 'will'], rest: ['be able to', ...after] }
    return { aux: [neg ? "can't" : 'can'], rest: after }
  }
  if (clause.verb) {
    const v = as(clause.verb, 'verb')
    const complement = clause.verb2 ? ['to', as(clause.verb2, 'verb').en.base, ...tail] : tail
    if (tense === 'future') return { aux: [neg ? "won't" : 'will'], rest: [v.en.base, ...complement] }
    if (tense === 'past') return neg ? { aux: ["didn't"], rest: [v.en.base, ...complement] } : { aux: [], rest: [v.en.past, ...complement] }
    if (v.stative) {
      return neg ? { aux: [third ? "doesn't" : "don't"], rest: [v.en.base, ...complement] }
        : { aux: [], rest: [third ? v.en.s : v.en.base, ...complement] }
    }
    return { aux: be(agr, 'present', neg), rest: [v.en.ing, ...complement] }
  }
  // Copula: describing words or a noun predicate.
  const description = clause.adjs.length
    ? [clause.adjs.map(a => as(a, 'adj').en).join(' and ')]
    : clause.predicate ? [englishNp(clause.predicate, 'predicate')] : []
  const beWords = be(agr, tense, neg)
  return { aux: beWords.slice(0, 1), rest: [...beWords.slice(1), ...description, ...tail] }
}

// Question with do-support when there is no auxiliary.
function englishQuestionAux(clause: Clause, agr: Agreement, tense: Tense, group: { aux: string[]; rest: string[] }) {
  if (group.aux.length) return group
  const third = agr.person === 3 && !agr.plural
  const v = as(clause.verb!, 'verb')
  const rest = [...group.rest]
  rest[0] = v.en.base
  return { aux: [tense === 'past' ? 'did' : third ? 'does' : 'do'], rest }
}

// A clause that is nothing but a time sign ("MONDAY") is said as the word: "Monday." / "Lunes."
function onlyTime(clause: Clause) {
  return !!clause.time && !clause.subject && !clause.predicate && !clause.object && !clause.extra && !clause.wh
    && !clause.verb && !clause.modal && !clause.adjs.length && !clause.adverbs.length && !clause.neg && !clause.maybe && !clause.please
}
const bareTime = (text: string) => text.replace(/^(on|sa) /, '')

// A predicate with no signed subject, said as signed: "Tired.", "Want water.", "Don't know.", "Can come."
function englishBare(clause: Clause): string[] {
  const neg = clause.neg
  const tail = englishTail(clause, clause.verb2 ?? clause.verb)
  const second = clause.verb2 ? as(clause.verb2, 'verb').en.base : undefined
  if (clause.modal) return [neg ? "can't" : 'can', second, ...tail].filter((word): word is string => !!word)
  if (clause.verb) {
    return [...(neg ? ["don't"] : []), as(clause.verb, 'verb').en.base, ...(second ? ['to', second] : []), ...tail]
  }
  return [...(neg ? ['not'] : []), clause.adjs.map(a => as(a, 'adj').en).join(' and '), ...tail]
}

function englishClause(clause: Clause): string {
  const tense = tenseOf(clause)
  const maybe = clause.maybe ? 'maybe' : undefined
  if (onlyTime(clause)) return finish([bareTime(as(clause.time!, 'time').en)], false)

  if (clause.imperative) {
    const tail = englishTail(clause, clause.verb2 ?? clause.verb)
    let core: string[]
    if (clause.modal) return ''
    if (clause.verb) {
      const v = as(clause.verb, 'verb')
      core = [v.en.base, ...(clause.verb2 ? ['to', as(clause.verb2, 'verb').en.base] : []), ...tail]
    } else core = ['be', clause.adjs.map(a => as(a, 'adj').en).join(' and '), ...tail]
    return finish([clause.please && 'please', clause.neg && "don't", ...core], false)
  }

  const agr = clause.subject ? agreement(clause.subject) : { person: 3 as const, plural: false }
  const hasPredicate = !!(clause.verb || clause.modal || clause.adjs.length || clause.predicate)

  if (clause.wh) {
    const wh = as(clause.wh, 'wh').en
    if (clause.wh === 'WHICH') return finish(['which', englishNp({ ...clause.subject!, poss: undefined, count: undefined }, 'object').replace(/^(a|an|the) /, '')], true)
    // A question word with nothing else signed: "How?", "Where tomorrow?"
    if (!clause.subject && !hasPredicate) return finish([maybe, wh, ...englishTail(clause, undefined)], true)
    // WHO as the subject: no inversion.
    if (!clause.subject) {
      const group = englishVerbGroup(clause, { person: 3, plural: false }, tense)
      return finish([maybe, wh, ...group.aux, ...group.rest], true)
    }
    const subject = englishNp(clause.subject, 'subject')
    if (!hasPredicate) {
      const beWords = be(agr, tense, clause.neg)
      const tail = englishTail(clause, undefined)
      if (clause.wh === 'HOW' || clause.wh === 'WHERE' || clause.wh === 'WHO' || clause.wh === 'WHAT') {
        return finish([maybe, wh, beWords[0], subject, ...beWords.slice(1), ...tail], true)
      }
      return finish([maybe, wh, ...tail], true)
    }
    // WHAT/WHERE stand in for the object: "What do you want?", "Where are you going?"
    let group = englishVerbGroup(clause, agr, tense)
    if (clause.verb || clause.modal) group = englishQuestionAux(clause, agr, tense, group)
    return finish([maybe, wh, ...group.aux, subject, ...group.rest, comingFrom(clause) && 'from'], true)
  }

  if (!hasPredicate) {
    if (!clause.subject) return finish([...englishTail(clause, undefined)], false)
    // IX-1 NO: "Not me." (it read "I." and lost the NO; Filipino already says "Hindi ako.").
    if (clause.neg) return finish([maybe, 'not', englishNp(clause.subject, 'object'), ...englishTail(clause, undefined)], false)
    return finish([maybe, englishNp(clause.subject, 'bare'), ...englishTail(clause, undefined)], false)
  }
  if (!clause.subject) return finish([maybe, ...englishBare(clause)], false)
  const group = englishVerbGroup(clause, agr, tense)
  const subject = englishNp(clause.subject!, 'subject')
  const politeEnd = clause.please ? [','] : []
  if (clause.yesNo) return finish([maybe, ...group.aux, subject, ...group.rest, ...politeEnd, clause.please && 'please'], true)
  return finish([maybe, subject, ...group.aux, ...group.rest, ...politeEnd, clause.please && 'please'], false)
}

// WHERE + COME asks where someone comes from: "Where are you coming from?" / "Saan ka galing?" (owner 2026-12-15 Q6:
// a grammar word may be added when it keeps the signed meaning). Only the plain question, nothing else signed.
function comingFrom(clause: Clause) {
  return clause.wh === 'WHERE' && clause.verb === 'COME' && !clause.verb2 && !clause.modal && !clause.object && !clause.extra
    && !clause.time && !clause.neg && !clause.adverbs.length && !clause.adjs.length && !!clause.subject
}

// ---------- 3b. Filipino ----------

const FIL_ANG: Record<string, string> = { 'IX-1': 'ako', 'IX-2': 'ka', 'IX-3': 'siya', 'IX-1pl': 'tayo', 'IX-2pl': 'kayo', 'IX-3pl': 'sila' }
const FIL_NG: Record<string, string> = { 'IX-1': 'ko', 'IX-2': 'mo', 'IX-3': 'niya', 'IX-1pl': 'natin', 'IX-2pl': 'ninyo', 'IX-3pl': 'nila' }
const FIL_SA: Record<string, string> = { 'IX-1': 'akin', 'IX-2': 'iyo', 'IX-3': 'kanya', 'IX-1pl': 'atin', 'IX-2pl': 'inyo', 'IX-3pl': 'kanila' }
const possToPron = (poss: string) => poss.replace('POSS-', 'IX-')

// The noun phrase without a case marker: "tatlong kaibigan ko".
function filipinoCore(np: NounPhrase): string {
  if (np.noun === 'HELP_NOUN') return 'tulong'
  const words: string[] = []
  if (np.noun && np.ident) {
    words.push(as(np.noun, 'noun').fil, identifierText(np.ident, 'fil'))
    if (np.poss) words.push(FIL_NG[possToPron(np.poss)])
    return words.join(' ')
  }
  if (np.count !== undefined) {
    const number = as(numberLabel(np.count), 'number').fil
    words.push(np.noun ? filipinoLink(number) : number)
  }
  if (np.noun) words.push(as(np.noun, 'noun').fil)
  if (np.poss) words.push(FIL_NG[possToPron(np.poss)])
  return words.join(' ')
}

type FilCase = 'ang' | 'ng' | 'sa'
function filipinoNp(np: NounPhrase, kase: FilCase): string {
  if (np.pron) return kase === 'ang' ? FIL_ANG[np.pron] : kase === 'ng' ? FIL_NG[np.pron] : 'sa ' + FIL_SA[np.pron]
  return kase + ' ' + filipinoCore(np)
}

const isEnclitic = (np: NounPhrase | undefined) => !!np?.pron

function filipinoTail(clause: Clause, objectMarker: FilCase | null): string[] {
  const words: string[] = []
  if (clause.object && objectMarker) words.push(objectMarker === 'ng' && clause.object.pron ? 'sa ' + FIL_SA[clause.object.pron] : filipinoNp(clause.object, objectMarker))
  if (clause.extra) {
    const prep = as(clause.extra.prep, 'prep').fil
    const np = clause.extra.np
    words.push(prep, np.pron ? (clause.extra.prep === 'WITH' ? FIL_ANG[np.pron].replace(/^ka$/, 'ikaw') : FIL_SA[np.pron]) : (clause.extra.prep === 'WITH' ? 'ang ' : '') + filipinoCore(np))
  }
  for (const adverb of clause.adverbs) {
    const entry = info(adverb)!
    words.push(entry.pos === 'adj' ? 'nang ' + entry.fil : (entry as Info<'adv'> | Info<'dir'>).fil)
  }
  if (clause.time) words.push(as(clause.time, 'time').fil)
  return words
}

// Places an enclitic pronoun after the clause-initial words (hindi, bakit,
// saan...), or after the predicate when there are none: "Hindi ako pagod",
// "Pagod ako". A full noun phrase goes after the predicate: "Pagod ang nanay ko".
function filipinoOrder(heads: string[], predicate: string[], subject: string | undefined, enclitic: boolean, rest: string[]) {
  if (!subject) return [...heads, ...predicate, ...rest]
  if (enclitic && heads.length) return [...heads, subject, ...predicate, ...rest]
  if (enclitic) return [...predicate.slice(0, 1), subject, ...predicate.slice(1), ...rest]
  return [...heads, ...predicate, subject, ...rest]
}

function filipinoAspect(verb: Info<'verb'>, tense: Tense) {
  const fil = verb.fil
  if (fil.kind !== 'actor') return ''
  return tense === 'past' ? fil.past : tense === 'future' ? fil.future : fil.present
}

function filipinoClause(clause: Clause): string | null {
  const tense = tenseOf(clause)
  const question = !!clause.wh
  const maybe = clause.maybe ? 'siguro' : undefined
  if (onlyTime(clause)) return finish([bareTime(as(clause.time!, 'time').fil)], false)

  if (clause.imperative) {
    if (clause.modal || !clause.verb) {
      if (!clause.adjs.length) return null
      return finish([clause.please && 'pakiusap,', clause.neg ? (clause.addressed ? 'huwag kang' : 'huwag') : '', clause.adjs.map(a => as(a, 'adj').fil).join(' at '), ...filipinoTail(clause, null)], false)
    }
    const v = as(clause.verb, 'verb')
    if (v.fil.kind !== 'actor') return null
    const objectPron = clause.object?.pron
    let core: string[]
    // Without a signed IX-2 a command adds no "ka" ("GO" -> "Pumunta.").
    const addressed = !!clause.addressed
    if (clause.neg) core = [addressed ? 'huwag kang' : 'huwag', clause.verb2 ? '' : v.fil.inf]
    else if (clause.verb === 'HELP' && objectPron && addressed) core = ['tulungan mo', FIL_ANG[objectPron].replace(/^ka$/, 'ikaw')]
    else core = [addressed ? v.fil.imp : v.fil.inf]
    const tail = clause.verb === 'HELP' && objectPron && addressed && !clause.neg ? filipinoTail({ ...clause, object: undefined }, null) : filipinoTail(clause, v.fil.marker)
    return finish([clause.please && 'pakiusap,', ...core, ...tail], false)
  }

  const subject = clause.subject
  const enclitic = isEnclitic(subject)
  const negHead = clause.neg ? ['hindi'] : []
  const whHead: string[] = []
  if (clause.wh) {
    const wh = clause.wh
    const hasPredicate = !!(clause.verb || clause.modal || clause.adjs.length || clause.predicate)
    if (!hasPredicate) {
      if (!subject) return finish([as(wh, 'wh').fil, ...filipinoTail(clause, null)], true)
      const word = { WHAT: 'ano', WHO: 'sino', WHERE: 'nasaan', HOW: 'kumusta', WHICH: 'alin' }[wh as 'WHAT']
      if (!word) return finish([as(wh, 'wh').fil, ...filipinoTail(clause, null)], true)
      if (wh === 'WHICH') return finish([filipinoLink('alin'), filipinoCore({ ...subject, poss: undefined, count: undefined })], true)
      return finish([word, enclitic ? FIL_ANG[subject.pron!] : filipinoNp(subject, 'ang'), ...filipinoTail(clause, null)], true)
    }
    if (wh === 'WHO' && !subject) {
      // "Sino ang pagod?", "Sino ang kumakain?", "Sino ang may gusto ng tubig?"
      const predicate = clause.adjs.length ? [clause.adjs.map(filipinoAdj).join(' at ')]
        : clause.verb ? filipinoPredicateWords(clause, tense, true) : null
      if (!predicate) return null
      return finish(['sino ang', ...negHead, ...predicate, ...filipinoTail(clause, clause.verb ? markerOf(clause) : null)], true)
    }
    if (wh === 'WHAT') {
      // "Ano ang gusto mo?", "Ano ang kinakain mo?"
      if (!clause.verb || clause.object || clause.verb2 || clause.modal) return null
      const v = as(clause.verb, 'verb')
      const word = v.fil.kind === 'pseudo' ? v.fil.word : v.fil.kind === 'actor' ? v.fil.objectFocus : undefined
      if (!word || !subject) return null
      return finish(['ano ang', word, subject.pron ? FIL_NG[subject.pron] : filipinoNp(subject, 'ng'), ...filipinoTail(clause, null)], true)
    }
    if (comingFrom(clause)) return finish(subject!.pron ? ['saan', FIL_ANG[subject!.pron], 'galing'] : ['saan galing', filipinoNp(subject!, 'ang')], true)
    whHead.push({ WHERE: 'saan', WHEN: 'kailan', WHY: 'bakit', HOW: 'paano' }[wh as 'WHERE'] ?? as(wh, 'wh').fil)
  }
  const heads = [...(maybe ? [maybe] : []), ...whHead, ...negHead]

  // Existential: HAVE, and SICK (may sakit). "May pera ako", "Wala akong pera".
  const existWord = clause.verb === 'HAVE' ? (clause.object ? filipinoCore(clause.object) : null)
    : !clause.verb && !clause.modal && clause.adjs.length === 1 && as(clause.adjs[0], 'adj').filExist ? as(clause.adjs[0], 'adj').fil : undefined
  if (existWord !== undefined) {
    if (existWord === null || clause.verb2) return null
    const tail = filipinoTail({ ...clause, object: undefined }, null)
    const lead = [...(maybe ? [maybe] : []), ...whHead]
    if (!subject) return finish([...lead, clause.neg ? 'wala' : 'may', existWord, ...tail], question)
    if (clause.neg) {
      return enclitic ? finish([...lead, 'wala', filipinoLink(FIL_ANG[subject.pron!]), existWord, ...tail], question)
        : finish([...lead, filipinoLink('wala'), existWord, filipinoNp(subject, 'ang'), ...tail], question)
    }
    return finish([...lead, 'may', existWord, enclitic ? FIL_ANG[subject.pron!] : filipinoNp(subject, 'ang'), ...tail], question)
  }

  // Describing words: "Pagod ako", "Mahina ang pandinig ko".
  if (!clause.verb && !clause.modal) {
    if (clause.adjs.length === 1 && as(clause.adjs[0], 'adj').filTemplate) {
      const owner = subject ? (subject.pron ? FIL_NG[subject.pron] : 'ng ' + filipinoCore(subject)) : ''
      return finish([...heads, as(clause.adjs[0], 'adj').filTemplate!.replace('{ng}', owner).trim(), ...filipinoTail(clause, null)], question)
    }
    const predicate = clause.adjs.length ? [clause.adjs.map(filipinoAdj).join(' at ')]
      : clause.predicate ? [filipinoCore(clause.predicate)] : null
    if (!predicate) {
      if (!subject) return finish(filipinoTail(clause, null), question)
      return finish([...heads, filipinoCore(subject) || FIL_ANG[subject.pron!].replace(/^ka$/, 'ikaw'), ...filipinoTail(clause, null)], question)
    }
    const subj = subject ? (enclitic ? FIL_ANG[subject.pron!] : filipinoNp(subject, 'ang')) : undefined
    return finish(filipinoOrder(heads, predicate, subj, enclitic, filipinoTail(clause, null)), question)
  }

  // Pseudo-verbs and CAN take the ng-form actor: "Gusto ko ng tubig", "Kaya kong pumunta".
  const v = clause.verb ? as(clause.verb, 'verb') : undefined
  if (clause.modal || v?.fil.kind === 'pseudo') {
    const pseudo = v?.fil.kind === 'pseudo' ? v.fil : undefined
    let word = pseudo ? pseudo.word : 'kaya'
    let localHeads = heads
    if (clause.neg && pseudo?.negative) { word = pseudo.negative; localHeads = heads.filter(h => h !== 'hindi') }
    else if (tense === 'past' && pseudo?.past) word = pseudo.past
    const actor = subject ? (enclitic ? FIL_NG[subject.pron!] : filipinoNp(subject, 'ng')) : undefined
    const second = clause.verb2 ? as(clause.verb2, 'verb') : undefined
    if (second && second.fil.kind !== 'actor') return null
    const tail = filipinoTail(clause, second ? (second.fil as { marker: FilCase }).marker : clause.object ? 'ng' : null)
    if (second) {
      const inf = (second.fil as { inf: string }).inf
      // The ligature joins the last word before the second verb: "gusto kong pumunta".
      const words = filipinoOrder(localHeads, [word], actor, enclitic, [])
      if (!enclitic && actor) words.push('na')
      else words[words.length - 1] = filipinoLink(words[words.length - 1])
      return finish([...words, inf, ...tail], question)
    }
    return finish(filipinoOrder(localHeads, [word], actor, enclitic, tail), question)
  }

  // Actor-focus verbs: "Kumakain ako", "Pupunta ako sa paaralan bukas".
  if (!v || v.fil.kind !== 'actor' || clause.verb2) return null
  const subj = subject ? (enclitic ? FIL_ANG[subject.pron!] : filipinoNp(subject, 'ang')) : undefined
  return finish(filipinoOrder(heads, [filipinoAspect(v, tense)], subj, enclitic, filipinoTail(clause, v.fil.marker)), question)
}

function markerOf(clause: Clause): FilCase | null {
  const v = clause.verb ? as(clause.verb, 'verb') : undefined
  return v?.fil.kind === 'actor' ? v.fil.marker : clause.object ? 'ng' : null
}

function filipinoPredicateWords(clause: Clause, tense: Tense, whoQuestion: boolean): string[] | null {
  const v = as(clause.verb!, 'verb')
  if (v.fil.kind === 'actor') return [filipinoAspect(v, tense)]
  if (v.fil.kind === 'pseudo') return whoQuestion ? ['may', v.fil.word] : [v.fil.word]
  return clause.object ? ['may'] : null
}

// ---------- 4. entry points ----------

export interface SignTranslation {
  text: string
  // 'grammar': every part was parsed; 'partial': some parts fell back to word-for-word.
  kind: 'grammar' | 'partial'
  sentences: string[]
}

function interjection(label: string, language: NlpLanguage) {
  if (label === 'NO') return language === 'fil' ? 'Hindi.' : 'No.'
  const entry = as(label, 'interj')
  return (language === 'fil' ? entry.fil : entry.en) + '.'
}

// NO covers only the describing word right after it: IX-1 NO GOOD SICK is "I am not good. I am sick." (owner
// 2026-12-15), not "I am not good and sick". The clause is split after that word and the subject said again.
function splitNegatedDescriptions(segments: Segment[]) {
  for (let i = 0; i < segments.length; i++) {
    const part = segments[i]
    if (!('clause' in part)) continue
    const labels = part.clause
    if (labels.some(label => ['verb', 'modal'].includes(pos(NEGATIVE_SIGNS[label] ?? label) ?? ''))) continue
    const no = labels.findIndex((label, index) => label === 'NO' && index + 2 < labels.length
      && pos(labels[index + 1]) === 'adj' && pos(labels[index + 2]) === 'adj')
    if (no >= 0) {
      const subject = labels.slice(0, no)
      segments.splice(i, 1, { clause: labels.slice(0, no + 2) }, { clause: [...subject, ...labels.slice(no + 2)] })
      continue
    }
    // NO between two describing words covers the second one only: IX-1 GOOD NO SICK is "I am good. I am not sick."
    const mid = labels.findIndex((label, index) => label === 'NO' && index > 0 && index + 1 < labels.length
      && pos(labels[index - 1]) === 'adj' && pos(labels[index + 1]) === 'adj')
    if (mid < 0) continue
    let start = mid - 1
    while (start > 0 && pos(labels[start - 1]) === 'adj') start--
    if (start === 0) continue
    const subject = labels.slice(0, start)
    segments.splice(i, 1, { clause: labels.slice(0, mid) }, { clause: [...subject, ...labels.slice(mid)] })
  }
}

// A describing word in a Filipino list: SICK keeps its "may" ("May sakit at pagod ako", not "Sakit at pagod ako").
function filipinoAdj(label: string) {
  const entry = as(label, 'adj')
  return entry.filExist ? 'may ' + entry.fil : entry.fil
}

// Grammatical sentences for a run of signs, or null when nothing fits.
export function translateSigns(labels: readonly string[], language: NlpLanguage,
  fallback: (labels: readonly string[]) => string): SignTranslation | null {
  const spoken = labels.filter(label => !SILENT.has(label))
  if (!spoken.length) return null
  const segments = segment(spoken)
  if (!segments) return null
  splitNegatedDescriptions(segments)
  const sentences: string[] = []
  let parsed = 0
  for (let index = 0; index < segments.length; index++) {
    const part = segments[index], next = segments[index + 1]
    // THANK_YOU HELP: "Thank you for your help." / "Salamat sa tulong mo." (owner 2026-12-15; adds "for your" only).
    if ('interj' in part && part.interj === 'THANK_YOU' && next && 'clause' in next && next.clause.length === 1 && next.clause[0] === 'HELP') {
      sentences.push(language === 'fil' ? 'Salamat sa tulong mo.' : 'Thank you for your help.'); parsed += 2; index++; continue
    }
    if ('interj' in part) { sentences.push(interjection(part.interj, language)); parsed++; continue }
    // PLEASE on its own.
    if (part.clause.length === 1 && part.clause[0] === 'PLEASE') { sentences.push(language === 'fil' ? 'Pakiusap.' : 'Please.'); parsed++; continue }
    const clause = parseClause(part.clause)
    let sentence = clause ? (language === 'fil' ? filipinoClause(clause) : englishClause(clause)) : null
    // Filipino yes/no question: "ba" after the pronoun ("Kaya ko bang tumulong sa iyo?").
    if (sentence && clause?.yesNo && language === 'fil')
      sentence = sentence.replace(/\b(ko|mo|ka|ako|siya|tayo|kayo|sila|niya|natin|ninyo|nila)ng\b/, '$1 bang').replace(/\.$/, '?')
    if (sentence) { sentences.push(sentence); parsed++ }
    else sentences.push(fallback(part.clause))
  }
  if (!parsed) return null
  return { text: sentences.filter(Boolean).join(' '), kind: parsed === segments.length ? 'grammar' : 'partial', sentences }
}

// The readings a sentence allows when no time sign says when (owner 2026-12-15 Q4, "Other meanings" under Correct):
// FSL marks time with a time sign, so IX-2 GO WHERE may be "Where are you going?", "Where did you go?" or "Where will
// you go?". Only the tense changes; nothing else is added. Empty unless the whole sentence parses and the readings
// differ. The first entry is the usual (present) reading.
export function sentenceMeanings(labels: readonly string[], language: NlpLanguage): { tense: Tense; text: string }[] {
  if (translateSigns(labels, language, () => '')?.kind !== 'grammar') return []
  const readings: { tense: Tense; text: string }[] = []
  for (const tense of ['present', 'past', 'future'] as const) {
    tenseReading = tense
    try {
      const text = translateSigns(labels, language, () => '')?.text
      if (text && !readings.some(reading => reading.text === text)) readings.push({ tense, text })
    } finally { tenseReading = null }
  }
  return readings.length > 1 ? readings : []
}

// ---------- 5. is the utterance finished? ----------

// How a run of signs (decoded readings, letters already joined into FS:
// words) stands as a sentence, for deciding when the signer has stopped:
//   terminal   - ends on a sign that closes a turn (THANK_YOU, GOODBYE, a
//                question word after other signs, a lone YES/NO)
//   incomplete - ends on something that expects more (WANT, CAN, POSS-1,
//                NUMBER, NAME, WITH, a spelled word that may still grow)
//   complete   - every part parses
//   invalid    - none of these (said word for word)
export type ParseState = 'terminal' | 'complete' | 'incomplete' | 'invalid'

const TERMINAL_SIGNS = new Set(['THANK_YOU', 'GOODBYE', 'WELCOME', 'SORRY'])

export function parseState(labels: readonly string[]): ParseState {
  const spoken = labels.filter(label => !SILENT.has(label))
  if (!spoken.length) return 'incomplete'
  const last = spoken[spoken.length - 1]
  const base = NEGATIVE_SIGNS[last] ?? last
  const entry = info(base)
  if (isSpelled(last) || /^[A-Z]$/.test(last)) return 'incomplete'
  if (entry) {
    if (entry.pos === 'modal' || entry.pos === 'poss' || entry.pos === 'prep') return 'incomplete'
    if (entry.pos === 'verb' && entry.control) return 'incomplete'
    if (entry.pos === 'noun' && (entry.identifier || base === 'NAME')) return 'incomplete'
  }
  if (TERMINAL_SIGNS.has(last) || (entry?.pos === 'wh' && spoken.length > 1)
    || (spoken.length === 1 && (last === 'YES' || last === 'NO'))) return 'terminal'
  return translateSigns(spoken, 'en', () => '')?.kind === 'grammar' ? 'complete' : 'invalid'
}
