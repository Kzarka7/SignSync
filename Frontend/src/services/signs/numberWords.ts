// Numbers written as words, in English and Filipino, read as digits for the avatar ("2026-12-17 Live Function
// Improvement Plan", E4 follow-up). Speech engines often write numbers as words ("room twelve", "forty two",
// "labindalawa", "alas siyete y medya"); once read as digits they get the same signs as typed digits (plan E5:
// one to ten have their own signs, larger numbers are signed digit by digit).
//
// Works on one clause's lower-case words and returns the spans to replace. A run of number words is one number
// ("two hundred and four" -> 204, "apatnapu't dalawa" -> 42); a unit after a unit, or tens after a unit, starts
// a new number ("seven thirty" -> 7 30, as a time "7:30" already reads). Ordinals read as their number
// ("fifteenth", "ika-labinlima", "ikalawang" -> 15, 15, 2); "first" and "second" only after "the", so
// "wait a second" stays a word. Spanish clock numbers count only after "alas" ("alas tres" -> 3), with
// "y medya" -> 30 and "y kinse" -> 15 for the minutes; "alas" itself is dropped.

type Kind = 'unit' | 'teen' | 'tens' | 'hundred' | 'thousand'

const ENGLISH_UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
const ENGLISH_TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const ENGLISH_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const ENGLISH_ORDINALS: Readonly<Record<string, number>> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, sixtieth: 60,
  seventieth: 70, eightieth: 80, ninetieth: 90,
}
// Only after "the" ("the second floor") or tens ("twenty first"); elsewhere they are usually not numbers ("wait a second", "First, ...").
const AMBIGUOUS_ORDINALS = new Set(['first', 'second'])

// Filipino 1-10; the -ng ligature ("dalawang", "limang") is taken off first.
const FILIPINO_UNITS: Readonly<Record<string, number>> = {
  isa: 1, dalawa: 2, tatlo: 3, apat: 4, lima: 5, anim: 6, pito: 7, walo: 8, siyam: 9,
}
// Tens: dalawampu, tatlumpu, apatnapu ... siyamnapu; "apatnapu't" (written "apatnaput" once the apostrophe is
// gone) and the ligature "dalawampung" too.
const FILIPINO_TENS_STEMS: Readonly<Record<string, number>> = {
  dalawa: 2, tatlu: 3, apat: 4, lima: 5, anim: 6, pitu: 7, walu: 8, siyam: 9,
}
const FILIPINO_TENS = /^(dalawa|tatlu|apat|lima|anim|pitu|walu|siyam)(?:m|n|na)?pu(?:ng|t)?$/
// Teens: labing-isa, labindalawa, labintatlo, labing-apat, labinlima, labing-anim, labimpito, labingwalo, labinsiyam.
const FILIPINO_TEEN = /^labi(?:ng|n|m)(.+)$/
const FILIPINO_TEEN_PREFIX = new Set(['labing', 'labin', 'labim'])
// Ordinals: "ika" + a number ("ika-15", "ika-labinlima", "ikalima"), and the two irregular ones.
const FILIPINO_ORDINALS: Readonly<Record<string, number>> = { unang: 1, ikalawa: 2, ikatlo: 3 }
// Spanish-derived clock hours, used after "alas" (alas uno ... alas dose), and the minutes after "y".
const SPANISH_HOURS: Readonly<Record<string, number>> = {
  uno: 1, una: 1, dos: 2, tres: 3, kuwatro: 4, kwatro: 4, singko: 5, sinko: 5, sais: 6, siyete: 7, syete: 7,
  otso: 8, nuwebe: 9, nwebe: 9, diyes: 10, dyes: 10, onse: 11, dose: 12,
}
const SPANISH_MINUTES: Readonly<Record<string, number>> = { medya: 30, kinse: 15 }

const withoutNg = (word: string) => word.endsWith('ng') && word.length > 4 ? word.slice(0, -2) : word

function filipinoUnit(word: string): number | undefined {
  if (word === 'sampu' || word === 'sampung') return 10
  return FILIPINO_UNITS[word] ?? FILIPINO_UNITS[withoutNg(word)]
}

interface Part { kind: Kind; value: number; ordinal?: boolean; link?: boolean }

// One word as a number part, or undefined. `previous` is the word before it (for "the second").
function partOf(word: string, previous: string | undefined): Part | undefined {
  if (/^\d+$/.test(word)) return undefined
  const unit = ENGLISH_UNITS.indexOf(word)
  if (unit >= 0) return { kind: 'unit', value: unit }
  const teen = ENGLISH_TEENS.indexOf(word)
  if (teen >= 0) return { kind: 'teen', value: 10 + teen }
  const tens = ENGLISH_TENS.indexOf(word)
  if (tens >= 2) return { kind: 'tens', value: tens * 10 }
  if (word === 'hundred') return { kind: 'hundred', value: 100 }
  if (word === 'thousand') return { kind: 'thousand', value: 1000 }
  const ordinal = ENGLISH_ORDINALS[word]
  if (ordinal !== undefined && (!AMBIGUOUS_ORDINALS.has(word) || previous === 'the' || ENGLISH_TENS.indexOf(previous ?? '') >= 2)) {
    return { kind: ordinal < 10 ? 'unit' : ordinal < 20 ? 'teen' : 'tens', value: ordinal, ordinal: true }
  }

  const filipino = filipinoUnit(word)
  if (filipino !== undefined) return { kind: filipino === 10 ? 'teen' : 'unit', value: filipino }
  const filipinoTens = FILIPINO_TENS.exec(word)
  if (filipinoTens) return { kind: 'tens', value: FILIPINO_TENS_STEMS[filipinoTens[1]] * 10, link: word.endsWith('t') }
  const filipinoTeen = FILIPINO_TEEN.exec(word)
  if (filipinoTeen && FILIPINO_UNITS[filipinoTeen[1]] !== undefined) return { kind: 'teen', value: 10 + FILIPINO_UNITS[filipinoTeen[1]] }
  if (word === 'daan' || word === 'raan' || word === 'daang' || word === 'raang') return { kind: 'hundred', value: 100 }
  if (word === 'libo' || word === 'libong') return { kind: 'thousand', value: 1000 }
  if (word === 'sandaan' || word === 'sandaang') return { kind: 'hundred', value: 100 }
  if (word === 'sanlibo' || word === 'sanlibong') return { kind: 'thousand', value: 1000 }
  const filipinoOrdinal = FILIPINO_ORDINALS[word] ?? FILIPINO_ORDINALS[withoutNg(word)]
  if (filipinoOrdinal !== undefined) return { kind: 'unit', value: filipinoOrdinal, ordinal: true }
  const ika = /^ika(.+)$/.exec(withoutNg(word))
  if (ika) {
    const rest = partOf(ika[1], undefined)
    if (rest && !rest.ordinal && rest.kind !== 'hundred' && rest.kind !== 'thousand') return { ...rest, ordinal: true }
  }
  return undefined
}

// Whether a hyphenated word is made only of number words ("forty-two", "labing-isa", "ika-15", "ika-labinlima", "alas-3"),
// so that it can be split into its parts first.
export function isNumberCompound(word: string): boolean {
  const parts = word.split('-').filter(Boolean)
  return parts.length > 1 && parts.every((part, i) => /^\d+$/.test(part) || ((part === 'ika' || part === 'alas') && i === 0)
    || FILIPINO_TEEN_PREFIX.has(part) || partOf(part, undefined) !== undefined)
}

export interface NumberSpan { start: number; end: number; numbers: string[] }

// Spans of number words in one clause (end exclusive), each with the digit strings that replace it.
export function readNumberWords(words: readonly string[]): NumberSpan[] {
  const spans: NumberSpan[] = []
  for (let i = 0; i < words.length;) {
    // "alas" + an hour: Spanish, Filipino, English or digits; then "y medya" / "y kinse".
    if (words[i] === 'alas' && i + 1 < words.length) {
      const hourWord = words[i + 1]
      const hour = /^\d+$/.test(hourWord) ? Number(hourWord) : SPANISH_HOURS[hourWord] ?? partOf(hourWord, undefined)?.value
      if (hour !== undefined && hour >= 1 && hour <= 12) {
        const numbers = [String(hour)]
        let end = i + 2
        const minutes = words[end] === 'y' ? SPANISH_MINUTES[words[end + 1]] : undefined
        if (minutes !== undefined) { numbers.push(String(minutes)); end += 2 }
        spans.push({ start: i, end, numbers })
        i = end
        continue
      }
    }
    // "15th", "1st": digits with an ordinal ending.
    const digitOrdinal = /^(\d+)(?:st|nd|rd|th)$/.exec(words[i])
    if (digitOrdinal) { spans.push({ start: i, end: i + 1, numbers: [digitOrdinal[1]] }); i++; continue }
    // "ika" on its own, from "ika-15" or "ika-labinlima": the ordinal prefix of the number after it.
    if (words[i] === 'ika' && i + 1 < words.length) {
      if (/^\d+$/.test(words[i + 1])) { spans.push({ start: i, end: i + 2, numbers: [words[i + 1]] }); i += 2; continue }
      const ordinal = readNumber(words, i + 1)
      if (ordinal) { spans.push({ start: i, end: ordinal.end, numbers: [String(ordinal.value)] }); i = ordinal.end; continue }
    }
    const read = readNumber(words, i)
    if (read) { spans.push({ start: i, end: read.end, numbers: [String(read.value)] }); i = read.end }
    else i++
  }
  return spans
}

function readNumber(words: readonly string[], start: number): { value: number; end: number } | undefined {
  let total = 0, chunk = 0, last: Kind | undefined, any = false, end = start
  let teenPrefix = false
  for (let i = start; i < words.length; i++) {
    const word = words[i]
    if (!any && word === 'a' && (words[i + 1] === 'hundred' || words[i + 1] === 'thousand')) {
      chunk = 1; last = 'unit'; any = true; end = i + 1; continue
    }
    if (FILIPINO_TEEN_PREFIX.has(word) && !teenPrefix && (last === undefined || last === 'hundred' || last === 'thousand')
      && filipinoUnit(words[i + 1] ?? '') !== undefined && filipinoUnit(words[i + 1])! < 10) {
      teenPrefix = true; continue
    }
    // "and" / "at" join only after hundred or thousand, and only when a number follows.
    if ((word === 'and' || word === 'at') && (last === 'hundred' || last === 'thousand') && partOf(words[i + 1] ?? '', word)) continue
    const part = partOf(word, words[i - 1])
    if (!part) break
    if (teenPrefix) { part.kind = 'teen'; part.value += 10; teenPrefix = false }
    const fits = part.kind === 'unit' ? last === undefined || last === 'tens' || last === 'hundred' || last === 'thousand'
      : part.kind === 'teen' || part.kind === 'tens' ? last === undefined || last === 'hundred' || last === 'thousand'
        : part.kind === 'hundred' ? (last === 'unit' || last === 'teen') && chunk < 100 || (last === undefined && part.value === 100 && /^san/.test(word))
          : last !== undefined && last !== 'thousand' || (last === undefined && /^san/.test(word))
    if (!fits) break
    if (part.kind === 'hundred') chunk = (chunk || 1) * 100
    else if (part.kind === 'thousand') { total += (chunk || 1) * 1000; chunk = 0 }
    else chunk += part.value
    last = part.kind
    any = true
    end = i + 1
    if (part.ordinal) break
  }
  return any ? { value: total + chunk, end } : undefined
}
