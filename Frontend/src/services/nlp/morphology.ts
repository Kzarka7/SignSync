// Word-form rules for the speech -> sign direction. Lemmatization is
// dictionary-guided: a candidate base form is only used when the sign
// lexicon knows it, so "is" never becomes "i" and unknown words stay as typed.

// Expand contractions before lookup so negation is visible:
// "don't know" -> "do not know", "can't" -> "can not".
const CONTRACTIONS: Readonly<Record<string, string>> = {
  ayoko: 'ayaw ko', ayokong: 'ayaw kong',
  "can't": 'can not', cant: 'can not', cannot: 'can not', "won't": 'will not', "shan't": 'shall not',
  "i'm": 'i am', im: 'i am', "let's": 'let us',
}
const PRONOUN_IS = new Set(['it', 'he', 'she', 'that', 'what', 'where', 'who', 'how', 'when', 'why', 'there', 'here'])

export function expandContractions(word: string): string[] {
  const w = word.toLowerCase().replace(/[’`]/g, "'")
  if (CONTRACTIONS[w]) return CONTRACTIONS[w].split(' ')
  let m = /^(\w+)n't$/.exec(w)
  if (m) return [m[1], 'not']
  m = /^(\w+)'(re|ve|ll|d|m)$/.exec(w)
  if (m) return [m[1], { re: 'are', ve: 'have', ll: 'will', d: 'would', m: 'am' }[m[2]]!]
  m = /^(\w+)'s$/.exec(w)
  if (m) return PRONOUN_IS.has(m[1]) ? [m[1], 'is'] : [m[1]]
  return [w.replace(/'/g, '')]
}

const ENGLISH_IRREGULAR: Readonly<Record<string, string>> = {
  went: 'go', gone: 'go', goes: 'go', ate: 'eat', eaten: 'eat', drank: 'drink', drunk: 'drink',
  came: 'come', knew: 'know', known: 'know', understood: 'understand', had: 'have', has: 'have',
  people: 'person', learnt: 'learn', stood: 'stand', taught: 'teach', saw: 'see', told: 'tell',
  families: 'family', parent: 'parents',
}

// Possible base forms of an English word, most likely first.
export function englishLemmas(word: string): string[] {
  const out: string[] = []
  const add = (w: string) => { if (w && !out.includes(w)) out.push(w) }
  if (ENGLISH_IRREGULAR[word]) add(ENGLISH_IRREGULAR[word])
  const doubled = (stem: string) => /([b-df-hj-np-tv-z])\1$/.test(stem) ? stem.slice(0, -1) : ''
  if (word.length > 4 && word.endsWith('ing')) {
    const stem = word.slice(0, -3)
    add(stem); add(stem + 'e'); add(doubled(stem))
  }
  if (word.length > 3 && word.endsWith('ied')) add(word.slice(0, -3) + 'y')
  if (word.length > 3 && word.endsWith('ed')) {
    const stem = word.slice(0, -2)
    add(stem); add(word.slice(0, -1)); add(doubled(stem))
  }
  if (word.length > 3 && word.endsWith('ies')) add(word.slice(0, -3) + 'y')
  if (word.length > 3 && word.endsWith('es')) add(word.slice(0, -2))
  if (word.length > 2 && word.endsWith('s') && !word.endsWith('ss')) add(word.slice(0, -1))
  return out
}

// Filipino verbs inflect with prefixes (nag-, mag-, ma-, ka-), infixes
// (-um-, -in-), suffixes (-an, -in) and reduplication of the first
// syllable (kakain, pupunta). Undo those, in combination.
const FIL_PREFIXES = ['nakakapag', 'nakaka', 'nakapag', 'makapag', 'ipinag', 'pinag', 'nag', 'mag', 'pag',
  'naka', 'maka', 'paki', 'na', 'ma', 'ka', 'pa', 'i']
const FIL_SUFFIXES = ['han', 'hin', 'an', 'in']

function withoutPrefix(word: string): string[] {
  const out = [word]
  for (const prefix of FIL_PREFIXES) {
    if (word.startsWith(prefix + '-')) out.push(word.slice(prefix.length + 1))
    else if (word.startsWith(prefix) && word.length - prefix.length >= 3) out.push(word.slice(prefix.length))
  }
  return out
}

function withoutInfix(word: string): string[] {
  const out = [word]
  // Vowel-initial words take -um-/-in- as a prefix: uminom -> inom.
  if (/^(um|in)[aeiou]/.test(word)) out.push(word.slice(2))
  const m = /^([^aeiou])(um|in)(.+)$/.exec(word)
  if (m) out.push(m[1] + m[3])
  return out
}

function withoutSuffix(word: string): string[] {
  const out = [word]
  for (const suffix of FIL_SUFFIXES) if (word.length - suffix.length >= 3 && word.endsWith(suffix)) out.push(word.slice(0, -suffix.length))
  return out
}

function withoutReduplication(word: string): string[] {
  const out = [word]
  const m = /^([^aeiou]?[aeiou])(.+)$/.exec(word)
  if (m && m[2].startsWith(m[1])) out.push(m[2])
  return out
}

export function filipinoLemmas(word: string): string[] {
  const out: string[] = []
  for (const a of withoutPrefix(word))
    for (const b of withoutReduplication(a))
      for (const c of withoutInfix(b))
        for (const d of withoutReduplication(c))
          for (const e of withoutSuffix(d)) if (e !== word && !out.includes(e)) out.push(e)
  return out
}

// Filipino ligature: "ko" + "ng" -> "kong", "tatlo" -> "tatlong", "apat" -> "apat na".
export function filipinoLink(word: string): string {
  if (/[aeiou]$/i.test(word)) return word + 'ng'
  if (/n$/i.test(word)) return word + 'g'
  return word + ' na'
}

// Undo a ligature on a pronoun or number: "kong" -> "ko", "akong" -> "ako".
export function withoutLigature(word: string): string {
  if (/^(ko|mo|ka|ako|siya|niya|tayo|kayo|sila|kami|natin|namin|nila|ninyo|isa|dalawa|tatlo|lima|pito|walo|sampu|iyo|kaniya|kanya)ng$/.test(word)) return word.slice(0, -2)
  return word
}
