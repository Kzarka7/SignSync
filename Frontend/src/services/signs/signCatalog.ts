import { FILIPINO } from '../nlp/signWords'
import { SIGN_LABEL_GROUPS, SIGN_LABEL_PROMPTS } from '../dataset/signLabelSearch'

// The live 100-sign model's labels (models/candidates/samples_100_signs_motion_e_v1 metadata).
export const LIVE_SIGN_LABELS: readonly string[] = `AGAIN BAD BOY CAN CANT COME COMMUNICATION CORRECT DAY DEAF DONT_KNOW DONT_UNDERSTAND DOWN DRINK EAT EIGHT
FAMILY FAST FATHER FINE FIVE FOUR FRIDAY FRIEND GIRL GO GOOD GOOD_AFTERNOON GOOD_EVENING GOOD_MORNING GRANDFATHER
GRANDMOTHER HAPPY HARD_OF_HEARING HAVE HEARING HELLO HELP HOW KNOW LEARN LEFT MAYBE MONDAY MONEY MOTHER NAME NEED NINE
NO NOT_FINE NUMBER ONE PERSON PLEASE RIGHT ROOM SAD SATURDAY SCHOOL SEVEN SICK SIGN SIX SLOW SORRY STAY STOP STUDENT
SUNDAY TEACHER TEN THANK_YOU THREE THURSDAY TIRED TODAY TOMORROW TUESDAY TWO UNDERSTAND UP WAIT WANT WATER
WAVE_GREETING WEDNESDAY WEEK WELCOME WHAT WHEN WHERE WHICH WHO WHY WITH WITHOUT WRONG YES YESTERDAY`.split(/\s+/)

export const PRONOUN_LABELS: readonly string[] = ['IX-1', 'IX-2', 'IX-3', 'IX-1pl', 'IX-2pl', 'IX-3pl',
  'POSS-1', 'POSS-2', 'POSS-3', 'POSS-1pl', 'POSS-2pl', 'POSS-3pl']

// Signs with a sign_* animation in the avatar GLB: the 100 live signs, PARENTS (composed from
// FATHER + MOTHER), GRANDPARENTS (from GRANDFATHER + GRANDMOTHER) and the 12 pronouns.
export const AVATAR_SIGN_LABELS: readonly string[] = [...LIVE_SIGN_LABELS, 'PARENTS', 'GRANDPARENTS', ...PRONOUN_LABELS]
const AVATAR_SET = new Set(AVATAR_SIGN_LABELS)

export const ALPHABET_LABELS: readonly string[] = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']

// Every clip in the avatar GLB: the signs above plus one fingerspelling clip
// per letter (sign_A ... sign_Z, right hand). scripts/syncAvatar.mjs refuses
// a GLB whose clips differ from this list.
export const AVATAR_CLIP_LABELS: readonly string[] = [...AVATAR_SIGN_LABELS, ...ALPHABET_LABELS]
const LETTER_SET = new Set(ALPHABET_LABELS)

export const hasAvatarSign = (label: string) => AVATAR_SET.has(label)
export const isLetterLabel = (label: string) => LETTER_SET.has(label)

// English meaning shown to users: "THANK_YOU" -> "Thank you", "IX-1" -> "I/Me".
export function signMeaning(label: string): string {
  const prompt = SIGN_LABEL_PROMPTS.get(label)
  if (prompt) return prompt
  if (label === 'DONT_KNOW') return "Don't know"
  if (label === 'DONT_UNDERSTAND') return "Don't understand"
  if (label === 'CANT') return "Can't"
  const words = label.toLowerCase().replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export const signFilipino = (label: string): string | undefined => FILIPINO[label]

export interface SignCategory {
  title: string
  labels: string[]
}

// Collector categories, limited to signs with an avatar animation.
export const SIGN_CATEGORIES: readonly SignCategory[] = SIGN_LABEL_GROUPS
  .map(group => ({ title: group.title, labels: group.labels.filter(hasAvatarSign) }))
  .filter(group => group.labels.length > 0)

const RELATED: readonly (readonly string[])[] = [
  ['MOTHER', 'FATHER', 'PARENTS', 'GRANDMOTHER', 'GRANDFATHER', 'GRANDPARENTS', 'FAMILY'],
  ['GOOD_MORNING', 'GOOD_AFTERNOON', 'GOOD_EVENING', 'HELLO', 'WAVE_GREETING'],
  ['KNOW', 'DONT_KNOW', 'UNDERSTAND', 'DONT_UNDERSTAND'],
  ['FINE', 'NOT_FINE', 'GOOD', 'BAD'],
  ['CAN', 'CANT'], ['WITH', 'WITHOUT'], ['CORRECT', 'WRONG'], ['YES', 'NO', 'MAYBE'],
  ['DEAF', 'HEARING', 'HARD_OF_HEARING'], ['TEACHER', 'STUDENT', 'SCHOOL', 'LEARN'],
  ['YESTERDAY', 'TODAY', 'TOMORROW', 'DAY', 'WEEK'], ['LEFT', 'RIGHT', 'UP', 'DOWN'], ['FAST', 'SLOW'],
  ['HAPPY', 'SAD', 'TIRED', 'SICK'], ['EAT', 'DRINK', 'WATER'], ['GO', 'COME', 'STAY', 'WAIT', 'STOP'],
  ['WHAT', 'WHY', 'WHERE', 'WHEN', 'WHO', 'WHICH', 'HOW'],
  ['IX-1', 'IX-2', 'IX-3', 'IX-1pl', 'IX-2pl', 'IX-3pl'], ['POSS-1', 'POSS-2', 'POSS-3', 'POSS-1pl', 'POSS-2pl', 'POSS-3pl'],
]

export function relatedSigns(label: string): string[] {
  const groups = RELATED.filter(group => group.includes(label))
  return [...new Set(groups.flat())].filter(other => other !== label && hasAvatarSign(other))
}

export function categoryOf(label: string): string | undefined {
  return SIGN_CATEGORIES.find(category => category.labels.includes(label))?.title
}
