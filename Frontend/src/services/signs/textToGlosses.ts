import { FILIPINO } from '../speech/signSpeech'
import { AVATAR_SIGN_LABELS, hasAvatarSign } from './signCatalog'

// Speech/text -> sign glosses for the avatar (speech -> sign direction).
// Longest phrase first ("good morning" is one sign), English and Filipino.
// Words with no sign are returned as words, never guessed; common function
// words that FSL does not sign on their own are dropped.

export type GlossToken =
  | { kind: 'sign'; label: string; source: string }
  | { kind: 'word'; text: string }

const MAX_PHRASE_WORDS = 4

// Extra English/Filipino ways to say a sign, beyond the label itself and FILIPINO.
const SYNONYMS: Record<string, string[]> = {
  HELLO: ['hi', 'hey', 'kumusta', 'kamusta'],
  THANK_YOU: ['thanks', 'thank you very much', 'salamat po', 'maraming salamat'],
  PLEASE: ['paki', 'pakiusap'],
  SORRY: ['im sorry', 'i am sorry', 'pasensya', 'pasensiya'],
  WELCOME: ['youre welcome', 'you are welcome', 'walang anuman'],
  YES: ['yeah', 'yep', 'oo', 'opo', 'oho'],
  NO: ['nope', 'hindi po'],
  FINE: ['ok', 'okay', 'alright', 'all right'],
  NOT_FINE: ['not okay', 'not ok', 'not fine'],
  DONT_KNOW: ['dont know', 'do not know', 'i dont know'],
  DONT_UNDERSTAND: ['dont understand', 'do not understand'],
  CANT: ['cant', 'cannot', 'can not'],
  MOTHER: ['mom', 'mommy', 'mama', 'nanay', 'inay'],
  FATHER: ['dad', 'daddy', 'papa', 'tatay', 'itay'],
  GRANDMOTHER: ['grandma', 'lola'],
  GRANDFATHER: ['grandpa', 'lolo'],
  HARD_OF_HEARING: ['hard of hearing'],
  WAVE_GREETING: ['wave'],
  SICK: ['ill'],
  HELP: ['tulong', 'tulungan'],
  WHERE: ['nasaan', 'saan'],
  WHAT: ['ano'],
  WATER: ['tubig'],
  ROOM: ['kwarto', 'kuwarto'],
  'IX-1': ['i', 'me', 'ako', 'akin'],
  'IX-2': ['you', 'ikaw', 'ka'],
  'IX-3': ['he', 'she', 'him', 'siya'],
  'IX-1pl': ['we', 'us', 'tayo', 'kami'],
  'IX-2pl': ['you all', 'kayo'],
  'IX-3pl': ['they', 'them', 'sila'],
  'POSS-1': ['my', 'mine', 'ko', 'aking'],
  'POSS-2': ['your', 'yours', 'mo', 'iyong'],
  'POSS-3': ['his', 'her', 'hers', 'its', 'niya', 'kanya', 'kaniya'],
  'POSS-1pl': ['our', 'ours', 'natin', 'namin'],
  'POSS-2pl': ['ninyo', 'inyo'],
  'POSS-3pl': ['their', 'theirs', 'nila'],
  ONE: ['1'], TWO: ['2'], THREE: ['3'], FOUR: ['4'], FIVE: ['5'],
  SIX: ['6'], SEVEN: ['7'], EIGHT: ['8'], NINE: ['9'], TEN: ['10'],
}

// Not signed on their own in FSL glossing; dropped rather than shown as missing.
const SKIPPED = new Set(['a', 'an', 'the', 'is', 'are', 'am', 'was', 'were', 'be', 'to', 'of', 'do', 'does', 'did',
  'and', 'ang', 'ng', 'sa', 'na', 'ay', 'po', 'ba', 'nga', 'naman', 'si', 'mga', 'at'])

export function normalizeWords(text: string): string[] {
  return text.toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

function buildLexicon(): Map<string, string> {
  const lexicon = new Map<string, string>()
  const add = (phrase: string, label: string) => {
    const key = normalizeWords(phrase).join(' ')
    if (key && !lexicon.has(key)) lexicon.set(key, label)
  }
  for (const label of AVATAR_SIGN_LABELS) {
    for (const synonym of SYNONYMS[label] ?? []) add(synonym, label)
    if (!/^(IX|POSS)-/.test(label)) add(label.replace(/_/g, ' '), label)
  }
  for (const [label, filipino] of Object.entries(FILIPINO)) if (hasAvatarSign(label)) add(filipino, label)
  return lexicon
}

const LEXICON = buildLexicon()

export function textToGlosses(text: string): GlossToken[] {
  const words = normalizeWords(text)
  const tokens: GlossToken[] = []
  for (let i = 0; i < words.length;) {
    let matched = false
    for (let size = Math.min(MAX_PHRASE_WORDS, words.length - i); size >= 1; size--) {
      const phrase = words.slice(i, i + size).join(' ')
      const label = LEXICON.get(phrase)
      if (label) {
        tokens.push({ kind: 'sign', label, source: phrase })
        i += size
        matched = true
        break
      }
    }
    if (matched) continue
    if (!SKIPPED.has(words[i])) tokens.push({ kind: 'word', text: words[i] })
    i++
  }
  return tokens
}

export const glossLabels = (tokens: GlossToken[]) =>
  tokens.flatMap(token => token.kind === 'sign' ? [token.label] : [])
