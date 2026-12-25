const indexingPrompts: [string, string][] = [
  ['IX-1', 'I/Me'],
  ['IX-2', 'You (singular)'],
  ['IX-3', 'That person'],
  ['IX-1pl', 'We/Us'],
  ['IX-2pl', 'You all'],
  ['IX-3pl', 'They/Them'],
]

const possessivePrompts: [string, string][] = [
  ['POSS-1', 'My/Mine'],
  ['POSS-2', 'Your/Yours (singular)'],
  ['POSS-3', 'His/Her/Hers/Its'],
  ['POSS-1pl', 'Our/Ours'],
  ['POSS-2pl', 'Your/Yours (you all)'],
  ['POSS-3pl', 'Their/Theirs'],
]

export const SIGN_LABEL_PROMPTS: ReadonlyMap<string, string> = new Map([...indexingPrompts, ...possessivePrompts])

export const SIGN_LABEL_GROUPS = [
  { title: 'Greetings and courtesy', labels: [
    'HELLO', 'WAVE_GREETING', 'THANK_YOU', 'PLEASE', 'SORRY', 'WELCOME',
    'GOOD_MORNING', 'GOOD_AFTERNOON', 'GOOD_EVENING',
  ] },
  { title: 'Conversation and feedback', labels: [
    'YES', 'NO', 'MAYBE', 'AGAIN', 'UNDERSTAND', 'DONT_UNDERSTAND', 'CORRECT', 'WRONG', 'FINE',
    'NOT_FINE', 'KNOW', 'DONT_KNOW', 'COMMUNICATION', 'SIGN',
    'CAN', 'CANT', 'WITH', 'WITHOUT',
  ] },
  { title: 'Questions', labels: ['WHAT', 'WHY', 'WHERE', 'WHEN', 'WHO', 'WHICH', 'HOW'] },
  { title: 'People and family', labels: [
    'PERSON', 'FRIEND', 'FAMILY', 'MOTHER', 'FATHER', 'PARENTS', 'GRANDMOTHER', 'GRANDFATHER', 'GRANDPARENTS',
    'DEAF', 'HEARING', 'HARD_OF_HEARING', 'NAME', 'BOY', 'GIRL',
  ] },
  { title: 'Indexing', labels: indexingPrompts.map(([label]) => label) },
  { title: 'Possessives', labels: possessivePrompts.map(([label]) => label) },
  { title: 'School and places', labels: ['SCHOOL', 'TEACHER', 'STUDENT', 'ROOM'] },
  { title: 'Daily needs and actions', labels: ['HELP', 'STAY', 'WAIT', 'EAT', 'DRINK', 'WATER', 'MONEY', 'FAST', 'SLOW',
    'GO', 'COME', 'WANT', 'NEED', 'HAVE', 'STOP', 'LEARN',
  ] },
  { title: 'Directions', labels: ['LEFT', 'RIGHT', 'UP', 'DOWN'] },
  { title: 'Feelings and health', labels: ['HAPPY', 'SAD', 'TIRED', 'SICK', 'GOOD', 'BAD'] },
  { title: 'Numbers', labels: ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'NUMBER'] },
  { title: 'Days and time', labels: [
    'DAY', 'WEEK',
    'YESTERDAY', 'TODAY', 'TOMORROW', 'SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY',
  ] },
  { title: 'Alphabet', labels: [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] },
]

export const DEFAULT_SIGN_LABELS = SIGN_LABEL_GROUPS.flatMap(group => group.labels)

export const RETIRED_SIGN_LABELS = new Set([
  'SLEEP', 'BATHROOM',
  // Dropped from the 2026-11 batch; kept out of the picker even if samples exist.
  'MAN', 'WOMAN', 'START', 'FINISH', 'OPEN', 'CLOSE', 'NEAR', 'FAR', 'ENTER', 'EXIT', 'DIRECTION',
])

export const MONTH_LABELS = new Set([
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST',
  'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
])

const NUMBER_LABELS: Record<string, string> = {
  '1': 'ONE', '2': 'TWO', '3': 'THREE', '4': 'FOUR', '5': 'FIVE',
  '6': 'SIX', '7': 'SEVEN', '8': 'EIGHT', '9': 'NINE', '10': 'TEN',
}

function normalize(value: string): string {
  return value.trim().toUpperCase().replace(/[\s_'’/()-]+/g, '')
}

export function findSignLabels(labels: string[], query: string): string[] {
  const term = normalize(query)
  if (!term) return []
  const exact = labels.filter(label => normalize(label) === term || label === NUMBER_LABELS[term])
  return exact.length ? exact : labels.filter(label =>
    normalize(label).includes(term) || normalize(SIGN_LABEL_PROMPTS.get(label) ?? '').includes(term),
  )
}
