// Signs and letters the joint v3 model (lab-joint-v3-all) confuses with each other, owner-reviewed 2026-12-14
// ("2026-12-14 Live Sentence Review"). Built from:
//   - held-out clips of joint v3 matched, folds 0-3, P1-P3 (All mode, full + crop views): a pair is listed when one
//     direction is wrong in at least 5% of that sign's clips
//   - the 2026-12-13 camera Lab exports (confirmed signs against the drill item)
// The context decoder may read a doubtful sign as its partner when the sentence clearly prefers it (contextDecoder.ts).
// Order inside a pair does not matter. Strongest pairs first (TWO/V: also a same-form class).
export const CONFUSABLE_PAIRS: readonly (readonly [string, string])[] = [
  ['TWO', 'V'], ['SIX', 'W'], ['CANT', 'CORRECT'], ['ONE', 'WHAT'], ['MONDAY', 'SATURDAY'], ['POSS-3', 'POSS-3pl'],
  ['WANT', 'WHERE'], ['BAD', 'MONEY'], ['TEN', 'TOMORROW'], ['GOOD_AFTERNOON', 'HAPPY'], ['GOOD_EVENING', 'HAPPY'],
  ['GOOD', 'THANK_YOU'], ['BAD', 'LEARN'], ['GOOD', 'STOP'], ['TWO', 'U'], ['PERSON', 'STUDENT'],
  ['MOTHER', 'POSS-3'], ['R', 'U'], ['GIRL', 'TOMORROW'], ['GRANDFATHER', 'GRANDMOTHER'], ['F', 'NINE'],
  ['MONEY', 'STOP'], ['PLEASE', 'POSS-1'], ['GOOD', 'MAYBE'], ['IX-2pl', 'IX-3pl'], ['MAYBE', 'WHERE'],
  ['HAVE', 'WHICH'], ['BOY', 'HEARING'], ['POSS-3', 'WAVE_GREETING'], ['STOP', 'WEEK'], ['H', 'THURSDAY'],
  ['HELP', 'WEEK'], ['B', 'POSS-3'], ['IX-1', 'IX-1pl'], ['IX-1pl', 'SORRY'], ['AGAIN', 'LEARN'], ['N', 'S'],
  ['SAD', 'STUDENT'], ['SLOW', 'TIRED'], ['TOMORROW', 'YESTERDAY'], ['AGAIN', 'STUDENT'],
  ['GOOD_AFTERNOON', 'GOOD_EVENING'], ['COMMUNICATION', 'SAD'], ['GOOD', 'MONEY'], ['SORRY', 'WRONG'], ['M', 'N'],
  ['D', 'DOWN'], ['W', 'WATER'], ['MOTHER', 'POSS-2'], ['NO', 'TWO'], ['A', 'S'], ['IX-1', 'SORRY'],
  ['LEARN', 'STOP'], ['IX-2', 'IX-3pl'], ['GOOD_MORNING', 'MONEY'], ['HEARING', 'KNOW'], ['DRINK', 'GOOD_AFTERNOON'],
  ['POSS-2', 'POSS-3'], ['C', 'DRINK'], ['MONEY', 'THANK_YOU'], ['MOTHER', 'WATER'], ['UNDERSTAND', 'X'],
  ['HELLO', 'WAIT'], ['HELP', 'MONEY'], ['YES', 'Z'], ['L', 'LEFT'], ['CANT', 'FRIEND'], ['TIRED', 'YESTERDAY'],
  ['CANT', 'GO'], ['HEARING', 'WHY'], ['COME', 'SIGN'], ['IX-3pl', 'Q'], ['FIVE', 'POSS-2'], ['B', 'FOUR'],
  ['HARD_OF_HEARING', 'IX-2pl'], ['DEAF', 'ONE'], ['GIRL', 'NOT_FINE'], ['GRANDMOTHER', 'TIRED'], ['KNOW', 'WHY'],
  ['HELP', 'NUMBER'], ['AGAIN', 'MONEY'], ['FAST', 'UNDERSTAND'], ['TODAY', 'WHERE'], ['GIRL', 'TEN'], ['U', 'UP'],
  ['IX-2', 'IX-2pl'], ['NUMBER', 'WEEK'], ['J', 'YESTERDAY'], ['F', 'FOUR'], ['MONDAY', 'WEDNESDAY'],
  ['MAYBE', 'TODAY'], ['IX-2pl', 'WEEK'], ['AGAIN', 'STOP'], ['HAPPY', 'STOP'], ['MOTHER', 'WAIT'],
  ['AGAIN', 'SLOW'], ['GRANDFATHER', 'YESTERDAY'], ['DOWN', 'ONE'], ['HELP', 'STOP'], ['COME', 'FRIEND'],
  ['IX-1pl', 'Q'], ['AGAIN', 'NUMBER'], ['HARD_OF_HEARING', 'WEEK'], ['BAD', 'GOOD'], ['BAD', 'MAYBE'],
  ['GO', 'SIGN'], ['B', 'HELLO'], ['SATURDAY', 'Z'], ['LEARN', 'SICK'], ['GOOD_MORNING', 'PLEASE'], ['IX-2', 'IX-3'],
  ['FAMILY', 'TODAY'], ['IX-2pl', 'IX-3'], ['EAT', 'WHO'], ['FINE', 'WATER'], ['IX-2pl', 'Z'],
  ['NOT_FINE', 'YESTERDAY'],
  // Owner 2026-12-15 ("2026-12-15 Continuous Signing and Sentence Plan"): in the 12-15 camera run of IX-1 NO GOOD SICK,
  // SICK near the forehead was read as KNOW (95%) and as DONT_KNOW (82-100%).
  ['KNOW', 'SICK'], ['DONT_KNOW', 'SICK'],
  // Live 12-15: HOW CAN I HELP YOU read HELP as TEN (99.4%) every time; the 12-13 drills read TOMORROW and TUESDAY as TEN.
  ['HELP', 'TEN'],
  // Phase 2.1 confusion audit ("2026-12-17 Sign Recognition Improvement Plan", Recognition Tests/confusion-pairs.json):
  // the owner's 19 recordings 12-10..12-15 replayed at 90%/50 ms on the deployed model and on fold 0 (never saw the
  // owner). Pairs misread at least 4 times over both boards, or 3 on one, that were not listed yet.
  ['IX-3', 'IX-3pl'], ['POSS-2pl', 'POSS-3pl'], ['IX-1pl', 'IX-3'], ['MAYBE', 'THANK_YOU'], ['W', 'X'], ['X', 'Y'],
  ['PERSON', 'SATURDAY'], ['R', 'RIGHT'], ['GRANDMOTHER', 'GRANDPARENTS'], ['DRINK', 'WELCOME'], ['SLOW', 'W'],
  ['MONDAY', 'YES'], ['IX-3pl', 'Z'], ['GOOD_MORNING', 'POSS-2'], ['COMMUNICATION', 'DRINK'], ['LEARN', 'SLOW'],
  ['DRINK', 'NUMBER'],
  // Owner 2026-12-22: NAME was read as CORRECT in both of P1's S10 recordings (IX-2 NAME WHAT, 94% and 99%).
  ['CORRECT', 'NAME'],
]

const partners = new Map<string, Set<string>>()
for (const [a, b] of CONFUSABLE_PAIRS) {
  if (!partners.has(a)) partners.set(a, new Set())
  if (!partners.has(b)) partners.set(b, new Set())
  partners.get(a)!.add(b)
  partners.get(b)!.add(a)
}

// The signs a label is confused with (empty when it has none).
export function confusablePartners(label: string): readonly string[] {
  return [...(partners.get(label) ?? [])]
}
