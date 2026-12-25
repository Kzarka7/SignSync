// Grammar facts about each sign label, shared by both NLP directions.
// Every entry is a draft for review by fluent Deaf FSL signers (sign side)
// and native speakers (English/Filipino wording).

export type Tense = 'past' | 'present' | 'future'

export interface EnglishVerb {
  base: string
  s: string
  past: string
  ing: string
}

// Filipino verbs: actor-focus verbs conjugate for aspect; "pseudo" verbs
// (gusto, kailangan, alam) take the ng-form actor and do not conjugate.
export type FilipinoVerb =
  | { kind: 'actor'; past: string; present: string; future: string; inf: string; imp: string;
      objectFocus?: string; marker: 'ng' | 'sa' }
  | { kind: 'pseudo'; word: string; negative?: string; past?: string }
  | { kind: 'exist' }

export type SignInfo =
  | { pos: 'pron'; person: 1 | 2 | 3; plural: boolean }
  | { pos: 'poss'; person: 1 | 2 | 3; plural: boolean }
  // identifier: followed by numbers it names one thing ("number two", "room 2") instead of being counted.
  // proper: a fingerspelled word (a name), said as written with no article.
  | { pos: 'noun'; en: string; plural: string; fil: string; mass?: boolean; family?: boolean; place?: boolean; pluralOnly?: boolean;
      identifier?: boolean; proper?: boolean }
  | { pos: 'verb'; en: EnglishVerb; fil: FilipinoVerb; stative?: boolean; control?: boolean; prep?: string }
  | { pos: 'modal' }
  | { pos: 'adj'; en: string; enAdverb?: string; fil: string; filExist?: boolean; filTemplate?: string }
  | { pos: 'time'; en: string; fil: string; tense?: Tense }
  | { pos: 'wh'; en: string; fil: string }
  | { pos: 'number'; value: number; en: string; fil: string }
  | { pos: 'neg' }
  | { pos: 'please' }
  | { pos: 'interj'; en: string; fil: string }
  | { pos: 'adv'; en: string; fil: string; front?: boolean }
  | { pos: 'dir'; en: string; fil: string }
  | { pos: 'prep'; en: string; fil: string }

const verb = (base: string, s: string, past: string, ing: string): EnglishVerb => ({ base, s, past, ing })
const actor = (past: string, present: string, future: string, inf: string, imp: string,
  marker: 'ng' | 'sa' = 'ng', objectFocus?: string): FilipinoVerb =>
  ({ kind: 'actor', past, present, future, inf, imp, marker, objectFocus })
const noun = (en: string, plural: string, fil: string, extra: Partial<Extract<SignInfo, { pos: 'noun' }>> = {}): SignInfo =>
  ({ pos: 'noun', en, plural, fil, ...extra })
const adj = (en: string, fil: string, extra: Partial<Extract<SignInfo, { pos: 'adj' }>> = {}): SignInfo =>
  ({ pos: 'adj', en, fil, ...extra })
const num = (value: number, en: string, fil: string): SignInfo => ({ pos: 'number', value, en, fil })
const day = (en: string, fil: string): SignInfo => ({ pos: 'time', en: 'on ' + en, fil: 'sa ' + fil })
const interj = (en: string, fil: string): SignInfo => ({ pos: 'interj', en, fil })

export const SIGN_LEXICON: Readonly<Record<string, SignInfo>> = {
  // Pronouns (pointing signs) and possessives.
  'IX-1': { pos: 'pron', person: 1, plural: false }, 'IX-2': { pos: 'pron', person: 2, plural: false },
  'IX-3': { pos: 'pron', person: 3, plural: false }, 'IX-1pl': { pos: 'pron', person: 1, plural: true },
  'IX-2pl': { pos: 'pron', person: 2, plural: true }, 'IX-3pl': { pos: 'pron', person: 3, plural: true },
  'POSS-1': { pos: 'poss', person: 1, plural: false }, 'POSS-2': { pos: 'poss', person: 2, plural: false },
  'POSS-3': { pos: 'poss', person: 3, plural: false }, 'POSS-1pl': { pos: 'poss', person: 1, plural: true },
  'POSS-2pl': { pos: 'poss', person: 2, plural: true }, 'POSS-3pl': { pos: 'poss', person: 3, plural: true },

  // People, places and things.
  BOY: noun('boy', 'boys', 'batang lalaki'), GIRL: noun('girl', 'girls', 'batang babae'),
  PERSON: noun('person', 'people', 'tao'), FRIEND: noun('friend', 'friends', 'kaibigan'),
  STUDENT: noun('student', 'students', 'estudyante'), TEACHER: noun('teacher', 'teachers', 'guro'),
  FAMILY: noun('family', 'families', 'pamilya'),
  MOTHER: noun('mother', 'mothers', 'nanay', { family: true }), FATHER: noun('father', 'fathers', 'tatay', { family: true }),
  GRANDMOTHER: noun('grandmother', 'grandmothers', 'lola', { family: true }),
  GRANDFATHER: noun('grandfather', 'grandfathers', 'lolo', { family: true }),
  PARENTS: noun('parents', 'parents', 'mga magulang', { pluralOnly: true }),
  GRANDPARENTS: noun('grandparents', 'grandparents', 'mga lolo at lola', { pluralOnly: true }),
  SCHOOL: noun('school', 'schools', 'paaralan', { place: true }), ROOM: noun('room', 'rooms', 'kuwarto', { identifier: true }),
  WATER: noun('water', 'water', 'tubig', { mass: true }), MONEY: noun('money', 'money', 'pera', { mass: true }),
  COMMUNICATION: noun('communication', 'communication', 'komunikasyon', { mass: true }),
  SIGN: noun('sign language', 'sign language', 'senyas', { mass: true }),
  NAME: noun('name', 'names', 'pangalan'), NUMBER: noun('number', 'numbers', 'numero', { identifier: true }),
  DAY: noun('day', 'days', 'araw'), WEEK: noun('week', 'weeks', 'linggo'),

  // Verbs.
  COME: { pos: 'verb', en: verb('come', 'comes', 'came', 'coming'), prep: 'to',
    fil: actor('dumating', 'dumarating', 'darating', 'pumunta', 'halika', 'sa') },
  GO: { pos: 'verb', en: verb('go', 'goes', 'went', 'going'), prep: 'to',
    fil: actor('pumunta', 'pumupunta', 'pupunta', 'pumunta', 'pumunta ka', 'sa') },
  EAT: { pos: 'verb', en: verb('eat', 'eats', 'ate', 'eating'),
    fil: actor('kumain', 'kumakain', 'kakain', 'kumain', 'kumain ka', 'ng', 'kinakain') },
  DRINK: { pos: 'verb', en: verb('drink', 'drinks', 'drank', 'drinking'),
    fil: actor('uminom', 'umiinom', 'iinom', 'uminom', 'uminom ka', 'ng', 'iniinom') },
  LEARN: { pos: 'verb', en: verb('learn', 'learns', 'learned', 'learning'),
    fil: actor('nag-aral', 'nag-aaral', 'mag-aaral', 'mag-aral', 'mag-aral ka', 'ng', 'pinag-aaralan') },
  STAY: { pos: 'verb', en: verb('stay', 'stays', 'stayed', 'staying'), prep: 'at',
    fil: actor('nanatili', 'nananatili', 'mananatili', 'manatili', 'manatili ka', 'sa') },
  WAIT: { pos: 'verb', en: verb('wait', 'waits', 'waited', 'waiting'), prep: 'for',
    fil: actor('naghintay', 'naghihintay', 'maghihintay', 'maghintay', 'maghintay ka', 'sa', 'hinihintay') },
  HELP: { pos: 'verb', en: verb('help', 'helps', 'helped', 'helping'),
    fil: actor('tumulong', 'tumutulong', 'tutulong', 'tumulong', 'tumulong ka', 'sa') },
  STOP: { pos: 'verb', en: verb('stop', 'stops', 'stopped', 'stopping'),
    fil: actor('tumigil', 'tumitigil', 'titigil', 'tumigil', 'tumigil ka', 'sa') },
  HAVE: { pos: 'verb', en: verb('have', 'has', 'had', 'having'), stative: true, fil: { kind: 'exist' } },
  WANT: { pos: 'verb', en: verb('want', 'wants', 'wanted', 'wanting'), stative: true, control: true,
    fil: { kind: 'pseudo', word: 'gusto', negative: 'ayaw' } },
  NEED: { pos: 'verb', en: verb('need', 'needs', 'needed', 'needing'), stative: true, control: true,
    fil: { kind: 'pseudo', word: 'kailangan' } },
  KNOW: { pos: 'verb', en: verb('know', 'knows', 'knew', 'knowing'), stative: true,
    fil: { kind: 'pseudo', word: 'alam' } },
  UNDERSTAND: { pos: 'verb', en: verb('understand', 'understands', 'understood', 'understanding'), stative: true,
    fil: { kind: 'pseudo', word: 'naiintindihan', past: 'naintindihan' } },
  CAN: { pos: 'modal' },

  // Describing words.
  BAD: adj('bad', 'masama'), GOOD: adj('good', 'mabuti'), FINE: adj('fine', 'mabuti'),
  CORRECT: adj('correct', 'tama'), WRONG: adj('wrong', 'mali'),
  HAPPY: adj('happy', 'masaya'), SAD: adj('sad', 'malungkot'), TIRED: adj('tired', 'pagod'),
  SICK: adj('sick', 'sakit', { filExist: true }),
  DEAF: adj('deaf', 'bingi'), HEARING: adj('hearing', 'nakakarinig'),
  HARD_OF_HEARING: adj('hard of hearing', 'mahina ang pandinig', { filTemplate: 'mahina ang pandinig {ng}' }),
  FAST: adj('fast', 'mabilis', { enAdverb: 'fast' }), SLOW: adj('slow', 'mabagal', { enAdverb: 'slowly' }),

  // Time, questions, numbers.
  TODAY: { pos: 'time', en: 'today', fil: 'ngayon', tense: 'present' },
  TOMORROW: { pos: 'time', en: 'tomorrow', fil: 'bukas', tense: 'future' },
  YESTERDAY: { pos: 'time', en: 'yesterday', fil: 'kahapon', tense: 'past' },
  MONDAY: day('Monday', 'Lunes'), TUESDAY: day('Tuesday', 'Martes'), WEDNESDAY: day('Wednesday', 'Miyerkules'),
  THURSDAY: day('Thursday', 'Huwebes'), FRIDAY: day('Friday', 'Biyernes'), SATURDAY: day('Saturday', 'Sabado'),
  SUNDAY: day('Sunday', 'Linggo'),
  WHAT: { pos: 'wh', en: 'what', fil: 'ano' }, WHY: { pos: 'wh', en: 'why', fil: 'bakit' },
  WHERE: { pos: 'wh', en: 'where', fil: 'saan' }, WHEN: { pos: 'wh', en: 'when', fil: 'kailan' },
  WHO: { pos: 'wh', en: 'who', fil: 'sino' }, WHICH: { pos: 'wh', en: 'which', fil: 'alin' },
  HOW: { pos: 'wh', en: 'how', fil: 'paano' },
  ONE: num(1, 'one', 'isa'), TWO: num(2, 'two', 'dalawa'), THREE: num(3, 'three', 'tatlo'),
  FOUR: num(4, 'four', 'apat'), FIVE: num(5, 'five', 'lima'), SIX: num(6, 'six', 'anim'),
  SEVEN: num(7, 'seven', 'pito'), EIGHT: num(8, 'eight', 'walo'), NINE: num(9, 'nine', 'siyam'),
  TEN: num(10, 'ten', 'sampu'),

  // Small words.
  NO: { pos: 'neg' }, PLEASE: { pos: 'please' },
  AGAIN: { pos: 'adv', en: 'again', fil: 'ulit' }, MAYBE: { pos: 'adv', en: 'maybe', fil: 'siguro', front: true },
  LEFT: { pos: 'dir', en: 'left', fil: 'sa kaliwa' }, RIGHT: { pos: 'dir', en: 'right', fil: 'sa kanan' },
  UP: { pos: 'dir', en: 'up', fil: 'sa taas' }, DOWN: { pos: 'dir', en: 'down', fil: 'sa baba' },
  WITH: { pos: 'prep', en: 'with', fil: 'kasama' }, WITHOUT: { pos: 'prep', en: 'without', fil: 'nang walang' },
  HELLO: interj('Hello', 'Kumusta'), WAVE_GREETING: interj('Hello', 'Kumusta'),
  // No model output: the sentence decoder reads WAVE_GREETING as GOODBYE when the context says so.
  GOODBYE: interj('Goodbye', 'Paalam'),
  GOOD_MORNING: interj('Good morning', 'Magandang umaga'), GOOD_AFTERNOON: interj('Good afternoon', 'Magandang hapon'),
  GOOD_EVENING: interj('Good evening', 'Magandang gabi'), THANK_YOU: interj('Thank you', 'Salamat'),
  SORRY: interj('Sorry', 'Pasensya na'), WELCOME: interj("You're welcome", 'Walang anuman'),
  YES: interj('Yes', 'Oo'),
}

// Signs that carry their own negation: DONT_KNOW = KNOW + not.
// Grammar facts for fingerspelled words with a reading of their own (signWords.ts SPELLED_WORDS):
// "IX-1pl NO O K" -> "We aren't okay." / "Hindi tayo okay."
export const SPELLED_LEXICON: Readonly<Record<string, SignInfo>> = {
  OK: adj('okay', 'okay'),
}

export const NEGATIVE_SIGNS: Readonly<Record<string, string>> = {
  DONT_KNOW: 'KNOW', DONT_UNDERSTAND: 'UNDERSTAND', CANT: 'CAN', NOT_FINE: 'FINE',
}
// The reverse, for speech -> sign: "not" + know -> DONT_KNOW.
export const NEGATIVE_FORM: Readonly<Record<string, string>> =
  Object.fromEntries(Object.entries(NEGATIVE_SIGNS).map(([negative, base]) => [base, negative]))

export const infoOf = (label: string): SignInfo | undefined => SIGN_LEXICON[label]
export const isTimeSign = (label: string) => SIGN_LEXICON[label]?.pos === 'time'
export const isQuestionSign = (label: string) => SIGN_LEXICON[label]?.pos === 'wh'
