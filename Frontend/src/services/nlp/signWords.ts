// Plain word readings of each sign label, used by the word-for-word
// fallback and by the speech -> sign lexicon. No imports, so the NLP
// modules, signSpeech and signCatalog can all share it without cycles.

// Only labels whose spoken English differs from the plain lowercase label.
export const ENGLISH_WORDS: Readonly<Record<string, string>> = {
  CANT: "can't",
  DONT_KNOW: "don't know",
  DONT_UNDERSTAND: "don't understand",
  WAVE_GREETING: 'hello',
  'IX-1': 'I', 'IX-2': 'you', 'IX-3': 'that person',
  'IX-1pl': 'we', 'IX-2pl': 'you all', 'IX-3pl': 'they',
  'POSS-1': 'my', 'POSS-2': 'your', 'POSS-3': 'his or her',
  'POSS-1pl': 'our', 'POSS-2pl': 'your', 'POSS-3pl': 'their',
}

// Every label of the live 100-sign model plus PARENTS, GRANDPARENTS and the 12 pronouns.
export const FILIPINO: Readonly<Record<string, string>> = {
  AGAIN: 'ulit', BAD: 'masama', BOY: 'batang lalaki', CAN: 'kaya', CANT: 'hindi kaya', COME: 'halika',
  COMMUNICATION: 'komunikasyon', CORRECT: 'tama', DAY: 'araw', DEAF: 'bingi', DONT_KNOW: 'hindi alam',
  DONT_UNDERSTAND: 'hindi naiintindihan', DOWN: 'baba', DRINK: 'inom', EAT: 'kain', EIGHT: 'walo',
  FAMILY: 'pamilya', FAST: 'mabilis', FATHER: 'tatay', FINE: 'mabuti', FIVE: 'lima', FOUR: 'apat',
  FRIDAY: 'Biyernes', FRIEND: 'kaibigan', GIRL: 'batang babae', GO: 'punta', GOOD: 'mabuti',
  GOOD_AFTERNOON: 'magandang hapon', GOOD_EVENING: 'magandang gabi', GOOD_MORNING: 'magandang umaga',
  GRANDFATHER: 'lolo', GRANDMOTHER: 'lola', GRANDPARENTS: 'mga lolo at lola', HAPPY: 'masaya', HARD_OF_HEARING: 'mahina ang pandinig',
  HAVE: 'mayroon', HEARING: 'nakakarinig', HELLO: 'kumusta', HELP: 'tulong', HOW: 'paano', KNOW: 'alam',
  LEARN: 'matuto', LEFT: 'kaliwa', MAYBE: 'siguro', MONDAY: 'Lunes', MONEY: 'pera', MOTHER: 'nanay',
  NAME: 'pangalan', NEED: 'kailangan', NINE: 'siyam', NO: 'hindi', NOT_FINE: 'hindi mabuti',
  NUMBER: 'numero', ONE: 'isa', PARENTS: 'mga magulang', PERSON: 'tao', PLEASE: 'pakiusap', RIGHT: 'kanan',
  ROOM: 'kuwarto', SAD: 'malungkot', SATURDAY: 'Sabado', SCHOOL: 'paaralan', SEVEN: 'pito',
  SICK: 'may sakit', SIGN: 'senyas', SIX: 'anim', SLOW: 'mabagal', SORRY: 'pasensya na',
  STAY: 'manatili', STOP: 'tigil', STUDENT: 'estudyante', SUNDAY: 'Linggo', TEACHER: 'guro',
  TEN: 'sampu', THANK_YOU: 'salamat', THREE: 'tatlo', THURSDAY: 'Huwebes', TIRED: 'pagod',
  TODAY: 'ngayon', TOMORROW: 'bukas', TUESDAY: 'Martes', TWO: 'dalawa', UNDERSTAND: 'naiintindihan',
  UP: 'taas', WAIT: 'hintay', WANT: 'gusto', WATER: 'tubig', WAVE_GREETING: 'kumusta', GOODBYE: 'paalam',
  WEDNESDAY: 'Miyerkules', WEEK: 'linggo', WELCOME: 'walang anuman', WHAT: 'ano', WHEN: 'kailan',
  WHERE: 'saan', WHICH: 'alin', WHO: 'sino', WHY: 'bakit', WITH: 'kasama', WITHOUT: 'wala',
  WRONG: 'mali', YES: 'oo', YESTERDAY: 'kahapon',
  'IX-1': 'ako', 'IX-2': 'ikaw', 'IX-3': 'siya', 'IX-1pl': 'tayo', 'IX-2pl': 'kayo', 'IX-3pl': 'sila',
  'POSS-1': 'akin', 'POSS-2': 'iyo', 'POSS-3': 'kanya', 'POSS-1pl': 'atin', 'POSS-2pl': 'inyo', 'POSS-3pl': 'kanila',
}

// A fingerspelled word reaches the grammar as one token, `FS:` + its letters
// (FS:VIC), built by the sentence decoder from a run of letter signs.
export const SPELLED_PREFIX = 'FS:'
export const isSpelled = (label: string) => label.startsWith(SPELLED_PREFIX)
// Fingerspelled words and abbreviations that have a reading of their own (owner-approved 2026-12-14:
// OK only). Their grammar facts are in signLexicon.ts (SPELLED_LEXICON). Anything else, usually a
// name, is said as written.
export const SPELLED_WORDS: Readonly<Record<string, { en: string; fil: string }>> = {
  OK: { en: 'Okay', fil: 'Okay' },
}
// "VIC" -> "Vic": a name is said as written, capitalised; a known word reads as itself ("OK" -> "Okay").
export const spelledWord = (label: string, language: 'en' | 'fil' = 'en') => {
  const word = label.slice(SPELLED_PREFIX.length)
  const known = SPELLED_WORDS[word.toUpperCase()]
  if (known) return known[language]
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
}
