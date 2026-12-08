import { ALPHABET_LABELS, LIVE_SIGN_LABELS, signMeaning } from '../signs/signCatalog'

// Scripts for the Live test run (pages/LiveTestPage.tsx): what the signer is
// asked to do, one item at a time, and what Live should caption for it.
// Pronouns (IX/POSS) are not in Live yet (Phase 5 Stage 3), so no script
// asks for them; add a pronoun script when Live recognizes them.

export type LiveTestMode = 'signs' | 'fingerspelling'
export type LiveTestItemKind = 'sign' | 'sequence' | 'spell' | 'idle'

export interface LiveTestItem {
  id: string
  kind: LiveTestItemKind
  // Labels Live should caption, in order. Empty for idle items: any caption is a false one.
  expected: string[]
  prompt: string
  // Idle items run for this long, then move on by themselves.
  idleSeconds?: number
}

export interface LiveTestScript {
  id: string
  title: string
  description: string
  mode: LiveTestMode
  // Shuffled per run with a recorded seed, so order effects average out but a run can be repeated.
  shuffle: boolean
  items: LiveTestItem[]
}

const readable = (label: string) => label.replace(/_/g, ' ')

const SENTENCES: [string[], string][] = [
  [['GOOD_MORNING', 'HOW'], 'Good morning, how are you?'],
  [['NAME', 'WHAT'], 'What is your name?'],
  [['HELP', 'PLEASE'], 'Help, please.'],
  [['WHERE', 'ROOM'], 'Where is the room?'],
  [['WANT', 'WATER'], 'I want water.'],
  [['SICK', 'TODAY'], 'I am sick today.'],
  [['DONT_UNDERSTAND', 'AGAIN', 'PLEASE'], "I don't understand, again please."],
  [['SLOW', 'PLEASE'], 'Slowly, please.'],
  [['FAMILY', 'WHERE'], 'Where is the family?'],
  [['TOMORROW', 'SCHOOL', 'GO'], 'Tomorrow I go to school.'],
  [['NEED', 'MONEY'], 'I need money.'],
  [['THANK_YOU', 'WELCOME'], 'Thank you. You are welcome.'],
  [['NUMBER', 'WHAT'], 'What is the number?'],
  // Composed signs: two gestures, one caption.
  [['PARENTS'], 'Sign FATHER then MOTHER (= PARENTS).'],
  [['GRANDPARENTS'], 'Sign GRANDFATHER then GRANDMOTHER (= GRANDPARENTS).'],
]

const NAMES = ['ANA', 'JUAN', 'MARIA', 'PEDRO', 'LUZ', 'ROSA']

const IDLE: [string, string][] = [
  ['idle-rest', 'Hands resting in your lap or on the table. Do not sign.'],
  ['idle-face', 'Touch your face, fix your hair or glasses. Do not sign.'],
  ['idle-talk', 'Talk with relaxed, natural hand movement. Do not sign.'],
  ['idle-object', 'Pick up a cup or phone and put it down. Do not sign.'],
]

export const LIVE_TEST_SCRIPTS: readonly LiveTestScript[] = [
  {
    id: 'signs100',
    title: '100 signs',
    description: 'Each Live sign once, in shuffled order.',
    mode: 'signs',
    shuffle: true,
    items: LIVE_SIGN_LABELS.map(label => ({
      id: `sign-${label}`, kind: 'sign', expected: [label],
      prompt: `${readable(label)} — ${signMeaning(label)}`,
    })),
  },
  {
    id: 'alphabet',
    title: 'Alphabet A–Z and names',
    description: 'Each letter once (shuffled), then six short names spelled as words.',
    mode: 'fingerspelling',
    shuffle: true,
    items: [
      ...ALPHABET_LABELS.map(letter => ({ id: `letter-${letter}`, kind: 'spell' as const, expected: [letter], prompt: `Letter ${letter}` })),
      ...NAMES.map(name => ({ id: `name-${name}`, kind: 'spell' as const, expected: [...name], prompt: `Spell the name ${name}` })),
    ],
  },
  {
    id: 'sentences',
    title: 'Short sentences',
    description: 'Two to three signs in a row, as in a conversation, plus the two composed signs.',
    mode: 'signs',
    shuffle: false,
    items: SENTENCES.map(([expected, meaning]) => ({
      id: `sentence-${expected.join('-')}`, kind: 'sequence', expected,
      prompt: `${expected.map(readable).join('  ·  ')} — ${meaning}`,
    })),
  },
  {
    id: 'idle',
    title: 'Not signing (false captions)',
    description: 'Four 20-second stretches of ordinary movement. Every caption here is a false one.',
    mode: 'signs',
    shuffle: false,
    items: IDLE.map(([id, prompt]) => ({ id, kind: 'idle', expected: [], prompt, idleSeconds: 20 })),
  },
]

export const scriptById = (id: string) => LIVE_TEST_SCRIPTS.find(script => script.id === id)

// Small seeded generator (mulberry32), so a run's order can be rebuilt from its seed.
function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Shuffles only the single-sign / single-letter items; multi-sign items keep their place at the end.
export function orderItems(script: LiveTestScript, seed: number): LiveTestItem[] {
  if (!script.shuffle) return [...script.items]
  const single = script.items.filter(item => item.expected.length === 1)
  const rest = script.items.filter(item => item.expected.length !== 1)
  const next = random(seed)
  for (let i = single.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[single[i], single[j]] = [single[j], single[i]]
  }
  return [...single, ...rest]
}
