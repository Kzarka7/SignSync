import { previewLabCaption } from '../landmarks/labCaptions'
import type { SpeechLanguage } from './speechOutputSettings'

// Sign -> spoken text. Recognized FSL signs arrive as model labels
// (THANK_YOU, IX-1, ...) in FSL order; this turns a run of them into one
// sentence to speak, in English (default) or Filipino.
//
// English uses the curated caption rules (labCaptions.ts) when they cover
// the whole run, otherwise a word-for-word reading. Filipino is always a
// word-for-word reading from the lexicon below - it is not grammatical
// Filipino syntax, and the wording is a draft for native-speaker review.

// Only labels whose spoken English differs from the plain lowercase label.
const ENGLISH: Readonly<Record<string, string>> = {
  CANT: "can't",
  DONT_KNOW: "don't know",
  DONT_UNDERSTAND: "don't understand",
  WAVE_GREETING: 'hello',
  'IX-1': 'I', 'IX-2': 'you', 'IX-3': 'that person',
  'IX-1pl': 'we', 'IX-2pl': 'you all', 'IX-3pl': 'they',
  'POSS-1': 'my', 'POSS-2': 'your', 'POSS-3': 'his or her',
  'POSS-1pl': 'our', 'POSS-2pl': 'your', 'POSS-3pl': 'their',
}

// Every label of the live 100-sign model plus PARENTS and the 12 pronouns.
export const FILIPINO: Readonly<Record<string, string>> = {
  AGAIN: 'ulit', BAD: 'masama', BOY: 'batang lalaki', CAN: 'kaya', CANT: 'hindi kaya', COME: 'halika',
  COMMUNICATION: 'komunikasyon', CORRECT: 'tama', DAY: 'araw', DEAF: 'bingi', DONT_KNOW: 'hindi alam',
  DONT_UNDERSTAND: 'hindi naiintindihan', DOWN: 'baba', DRINK: 'inom', EAT: 'kain', EIGHT: 'walo',
  FAMILY: 'pamilya', FAST: 'mabilis', FATHER: 'tatay', FINE: 'mabuti', FIVE: 'lima', FOUR: 'apat',
  FRIDAY: 'Biyernes', FRIEND: 'kaibigan', GIRL: 'batang babae', GO: 'punta', GOOD: 'mabuti',
  GOOD_AFTERNOON: 'magandang hapon', GOOD_EVENING: 'magandang gabi', GOOD_MORNING: 'magandang umaga',
  GRANDFATHER: 'lolo', GRANDMOTHER: 'lola', HAPPY: 'masaya', HARD_OF_HEARING: 'mahina ang pandinig',
  HAVE: 'mayroon', HEARING: 'nakakarinig', HELLO: 'kumusta', HELP: 'tulong', HOW: 'paano', KNOW: 'alam',
  LEARN: 'matuto', LEFT: 'kaliwa', MAYBE: 'siguro', MONDAY: 'Lunes', MONEY: 'pera', MOTHER: 'nanay',
  NAME: 'pangalan', NEED: 'kailangan', NINE: 'siyam', NO: 'hindi', NOT_FINE: 'hindi mabuti',
  NUMBER: 'numero', ONE: 'isa', PARENTS: 'mga magulang', PERSON: 'tao', PLEASE: 'pakiusap', RIGHT: 'kanan',
  ROOM: 'kuwarto', SAD: 'malungkot', SATURDAY: 'Sabado', SCHOOL: 'paaralan', SEVEN: 'pito',
  SICK: 'may sakit', SIGN: 'senyas', SIX: 'anim', SLOW: 'mabagal', SORRY: 'pasensya na',
  STAY: 'manatili', STOP: 'tigil', STUDENT: 'estudyante', SUNDAY: 'Linggo', TEACHER: 'guro',
  TEN: 'sampu', THANK_YOU: 'salamat', THREE: 'tatlo', THURSDAY: 'Huwebes', TIRED: 'pagod',
  TODAY: 'ngayon', TOMORROW: 'bukas', TUESDAY: 'Martes', TWO: 'dalawa', UNDERSTAND: 'naiintindihan',
  UP: 'taas', WAIT: 'hintay', WANT: 'gusto', WATER: 'tubig', WAVE_GREETING: 'kumusta',
  WEDNESDAY: 'Miyerkules', WEEK: 'linggo', WELCOME: 'maligayang pagdating', WHAT: 'ano', WHEN: 'kailan',
  WHERE: 'saan', WHICH: 'alin', WHO: 'sino', WHY: 'bakit', WITH: 'kasama', WITHOUT: 'wala',
  WRONG: 'mali', YES: 'oo', YESTERDAY: 'kahapon',
  'IX-1': 'ako', 'IX-2': 'ikaw', 'IX-3': 'siya', 'IX-1pl': 'tayo', 'IX-2pl': 'kayo', 'IX-3pl': 'sila',
  'POSS-1': 'akin', 'POSS-2': 'iyo', 'POSS-3': 'kanya', 'POSS-1pl': 'atin', 'POSS-2pl': 'inyo', 'POSS-3pl': 'kanila',
}

const QUESTION_LABELS = new Set(['WHAT', 'WHY', 'WHERE', 'WHEN', 'WHO', 'WHICH', 'HOW'])
// Labels that are not words to say (idle / rest outputs of older models).
const SILENT_LABELS = new Set(['REST', 'IDLE', 'IDLE_MOVEMENT'])

function plainWord(label: string) {
  return label.toLowerCase().replace(/_/g, ' ')
}

export function signWord(label: string, language: SpeechLanguage): string {
  if (language === 'fil') return FILIPINO[label] ?? ENGLISH[label] ?? plainWord(label)
  return ENGLISH[label] ?? plainWord(label)
}

function finishSentence(words: readonly string[], question: boolean) {
  const text = words.join(' ').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  const capitalized = text.charAt(0).toUpperCase() + text.slice(1)
  return /[.!?]$/.test(capitalized) ? capitalized : capitalized + (question ? '?' : '.')
}

// One spoken sentence for a run of signs, or '' when nothing is sayable.
export function signsToSentence(labels: readonly string[], language: SpeechLanguage): string {
  const spoken = labels.filter(label => !SILENT_LABELS.has(label))
  if (!spoken.length) return ''
  const question = spoken.some(label => QUESTION_LABELS.has(label))
  if (language === 'en') {
    const curated = previewLabCaption(spoken)
    if (curated?.caption && curated.kind !== 'fallback') {
      const caption = curated.caption
      return question && caption.endsWith('.') ? caption.slice(0, -1) + '?' : caption
    }
  }
  return finishSentence(spoken.map(label => signWord(label, language)), question)
}

// A fingerspelled word (usually a name) is said as written in either
// language; all-caps letters are read as a word, not spelled out.
export function fingerspelledToSentence(word: string): string {
  const text = word.trim()
  if (!text) return ''
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase() + '.'
}
