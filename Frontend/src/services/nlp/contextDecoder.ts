import { confusablePartners } from './confusablePairs'
import { infoOf, NEGATIVE_SIGNS } from './signLexicon'
import { translateSigns } from './signsToText'
import { SPELLED_PREFIX, SPELLED_WORDS } from './signWords'
import type { ConversationMessage } from '../../types/message'

// Sign -> reading in context. The model names a sign by its form; what that
// form means depends on the sentence around it:
//   - Same-form classes: TWO and V are one handshape. Whichever the model
//     picks, both are candidates with the same score and only the sentence
//     decides ("NUMBER V" -> NUMBER TWO; "J O TWO" -> J O V).
//   - One sign, several readings: WAVE_GREETING is HELLO or GOODBYE.
//   - Confusions: a doubtful sign (score below doubtScore, or its partner
//     close behind in the top 3) may be read as a sign it is often confused
//     with (confusablePairs.ts), at a cost, so it changes only when the
//     sentence clearly prefers it. A confident sign is never changed.
//   - Left out (final sentence only, owner 2026-12-15 Q2): a doubtful sign
//     that the sentence cannot use (often the movement between two signs read
//     as a sign: IX-2 COME GO STUDENT WHERE) may be left out, at most
//     maxDrops per sentence and at a cost, so only when the sentence without
//     it is grammatical and with it is not. It stays in the message, struck
//     through, and Correct puts it back. Letters and numbers are never left out.
// Every combination is scored: recognition (log score) + patterns (letters
// come in runs, numbers follow NUMBER/ROOM or come before a noun, greeting
// position) + how well the grammar parses it. The best one is the reading.
// Draft rules for review by Deaf FSL signers.

export interface DecoderSign {
  requestId: string
  label: string
  score: number
  decisionMs: number
  alternatives?: readonly { label: string; score: number }[]
}

export type DecodedBy = 'model' | 'class' | 'context' | 'dropped'
export interface DecodedSign extends DecoderSign {
  reading: string
  decodedBy: DecodedBy
}

export interface DecoderContext {
  // The signer's previous sentence ended with THANK_YOU.
  signerThanked?: boolean
  // Staff's last message was a farewell or thanks.
  staffFarewell?: boolean
}

export interface Decoded {
  signs: DecodedSign[]
  // The readings for the grammar: letter runs joined into FS: words.
  labels: string[]
}

// Signs that share one form (owner-confirmed pairs only).
export const SAME_FORM_CLASSES: readonly (readonly string[])[] = [['TWO', 'V']]
// One model label, several meanings.
export const SIGN_READINGS: Readonly<Record<string, readonly string[]>> = { WAVE_GREETING: ['HELLO', 'GOODBYE'] }
export const GREETING_SIGNS = new Set(['HELLO', 'WAVE_GREETING', 'GOOD_MORNING', 'GOOD_AFTERNOON', 'GOOD_EVENING'])

export const DECODER_SETTINGS = {
  // A confirmed sign below this score may be a confusion (2026-12-13 camera runs: wrong signs median 0.973,
  // right 0.999; 0.995 catches 43 of 54 errors). At or above it the model's pick stands.
  doubtScore: .995,
  // A confusion partner in the top 3 within this of the winner counts even above doubtScore...
  altMargin: .25,
  // ...and every partner pays this on top of its own (lower) log score.
  altPenalty: 1,
  beamWidth: 32,
  // Letters further apart than this are two words (J-O-N  ...  D-O-E). Camera runs: confirmed letters land
  // 2.4 s apart (median), 4.3 s at the 90th percentile; hands down already ends the utterance.
  letterWordGapMs: 4500,
  fit: { grammar: 3, partial: 1 },
  // Leaving out a doubtful sign costs this (a grammatical sentence gains fit.grammar), at most maxDrops per sentence.
  dropPenalty: 1.2,
  // In the finished sentence a confusion partner costs at most this (the model's leftover score undersells a known
  // confusion: HELP read as TEN at 99.4%, HELP 0.2%). Above dropPenalty, so leaving a sign out still comes first.
  pairFloor: 1.8,
  maxDrops: 2,
} as const

// The reading of a left-out sign.
const DROPPED = ''

const SILENT = new Set(['REST', 'IDLE', 'IDLE_MOVEMENT'])
const isLetter = (label: string) => /^[A-Z]$/.test(label)
const isNumber = (label: string) => infoOf(label)?.pos === 'number'
const isNoun = (label: string) => infoOf(label)?.pos === 'noun'
// Question words, negation and time carry the sentence's kind and time: never left out, and a cheap confusion swap
// never turns a sign into one ("HOW TEN" must not become "How will you be tomorrow?", HEARING WHY not "Hearing.").
const carriesMeaning = (label: string) => !!NEGATIVE_SIGNS[label] || ['wh', 'neg', 'time'].includes(infoOf(label)?.pos ?? '')
const isIdentifier = (label: string) => { const entry = infoOf(label); return entry?.pos === 'noun' && !!entry.identifier }

interface Candidate { reading: string; logp: number; decodedBy: DecodedBy }

const logOf = (score: number) => Math.log(Math.max(score, 1e-3))
const readingsOf = (label: string) => SIGN_READINGS[label] ?? [label]
const formsOf = (label: string) => SAME_FORM_CLASSES.find(forms => forms.includes(label)) ?? [label]

export function candidatesFor(sign: DecoderSign, allowDrops = false): Candidate[] {
  const found = new Map<string, Candidate>()
  const add = (candidate: Candidate) => {
    const previous = found.get(candidate.reading)
    if (!previous || previous.logp < candidate.logp) found.set(candidate.reading, candidate)
  }
  // The model's pick, its same-form partners and their readings: all at the model's score.
  for (const form of formsOf(sign.label)) {
    for (const reading of readingsOf(form)) {
      add({ reading, logp: logOf(sign.score), decodedBy: form === sign.label && reading === form ? 'model' : 'class' })
    }
  }
  // Confusion partners (confusablePairs.ts), only while the sign is doubtful: a low score, or the partner close
  // behind in the top 3. The partner's score is what the model left over (1 - score) or its own top-3 score,
  // whichever is higher, minus a penalty, so only a clear grammar win changes the sign. A confident sign
  // (>= doubtScore) is never changed; runner-ups that are not confusion partners are not used.
  for (const partner of confusablePartners(sign.label)) {
    if (SILENT.has(partner)) continue
    const listed = sign.alternatives?.find(alternative => alternative.label === partner)
    const close = !!listed && sign.score - listed.score <= DECODER_SETTINGS.altMargin
    if (sign.score >= DECODER_SETTINGS.doubtScore && !close) continue
    const score = Math.max(listed?.score ?? 0, 1 - sign.score)
    const logp = logOf(score) - DECODER_SETTINGS.altPenalty
    for (const reading of readingsOf(partner)) {
      add({ reading, logp: allowDrops && !carriesMeaning(reading) ? Math.max(logp, -DECODER_SETTINGS.pairFloor) : logp, decodedBy: 'context' })
    }
  }
  if (allowDrops && sign.score < DECODER_SETTINGS.doubtScore && !isLetter(sign.label) && !isNumber(sign.label) && !carriesMeaning(sign.label))
    add({ reading: DROPPED, logp: -DECODER_SETTINGS.dropPenalty, decodedBy: 'dropped' })
  return [...found.values()]
}

// Letter runs become one FS: word; a long gap between letters splits words.
export function joinLetters(readings: readonly string[], times: readonly number[]): string[] {
  const labels: string[] = []
  let word = '', lastMs = -Infinity
  const close = () => { if (word) labels.push(SPELLED_PREFIX + word); word = '' }
  readings.forEach((reading, index) => {
    // The same sign twice in a row is said once ("BAD BAD" -> "bad"): on camera runs it is
    // mostly one sign confirmed twice. Letters (ANNA) and numbers (ROOM TWO TWO = room 22) may repeat.
    if (!isLetter(reading) && !isNumber(reading) && !word && labels[labels.length - 1] === reading) return
    if (!isLetter(reading)) { close(); labels.push(reading); return }
    if (word && times[index] - lastMs > DECODER_SETTINGS.letterWordGapMs) close()
    word += reading
    lastMs = times[index]
  })
  close()
  return joinKnownWords(labels)
}

// Two neighbouring spelled words that together are a known word are one (O ... K -> OK).
function joinKnownWords(labels: string[]): string[] {
  const out: string[] = []
  for (const label of labels) {
    const last = out[out.length - 1]
    const joined = last?.startsWith(SPELLED_PREFIX) && label.startsWith(SPELLED_PREFIX)
      ? last.slice(SPELLED_PREFIX.length) + label.slice(SPELLED_PREFIX.length) : ''
    if (joined && SPELLED_WORDS[joined]) out[out.length - 1] = SPELLED_PREFIX + joined
    else out.push(label)
  }
  return out
}

// WAVE_GREETING by its place in the sentence (owner 2026-12-15, "2026-12-15 Live Sign Acceptance Plan" Q1):
// it opens a sentence -> HELLO; it ends a sentence of two or more signs -> GOODBYE; alone -> HELLO unless the
// conversation is closing (staff's last message was a farewell or thanks, or the signer's previous sentence
// ended with THANK_YOU). Greeting earlier in the conversation no longer turns later waves into GOODBYE.
function greetingScore(reading: string, index: number, readings: readonly string[], context: DecoderContext) {
  const goodbye = reading === 'GOODBYE'
  let score = goodbye ? 0 : .1 // a tie stays HELLO
  const alone = readings.length === 1
  if (alone) score += (context.staffFarewell || context.signerThanked) === goodbye ? 2 : 0
  else if (index === 0) score += goodbye ? 0 : 2
  else if (index === readings.length - 1) score += goodbye ? 2 : 0
  return score
}

// Local patterns. `complete` is false while scoring a prefix (no next sign yet).
function patternScore(readings: readonly string[], signs: readonly DecoderSign[], context: DecoderContext, complete: boolean) {
  let score = 0
  readings.forEach((reading, index) => {
    const previous = readings[index - 1]
    const next = readings[index + 1]
    // Two different signs read as the same one would be said once ("MOTHER WATER" -> "MOTHER MOTHER" ->
    // "My mother."): the decoder must not make a repeat the signer didn't sign.
    if (index > 0 && reading === previous && signs[index].label !== signs[index - 1].label && !isLetter(reading) && !isNumber(reading)) score -= 5
    if (isLetter(reading)) {
      if ((previous && isLetter(previous)) || (next && isLetter(next))) score += 1
      else if (previous === 'NAME') score += 1
      else if (complete || index < readings.length - 1) score -= 3 // a lone letter among signs
    }
    if (isNumber(reading)) {
      if (previous && (isIdentifier(previous) || isNumber(previous))) score += 2
      if (next && isNoun(next)) score += 1
      if ((previous && isLetter(previous)) || (next && isLetter(next))) score -= 2
    }
    if (signs[index].label === 'WAVE_GREETING' && (reading === 'HELLO' || reading === 'GOODBYE')) {
      score += greetingScore(reading, index, complete ? readings : [...readings, '…'], context)
    }
  })
  return score
}

function fitScore(labels: readonly string[]) {
  const result = translateSigns(labels, 'en', () => '')
  return result?.kind === 'grammar' ? DECODER_SETTINGS.fit.grammar : result?.kind === 'partial' ? DECODER_SETTINGS.fit.partial : 0
}

// allowDrops: the finished sentence may leave out doubtful signs (see the top); off while the signer is still signing,
// so the chips do not come and go.
export function decodeSigns(input: readonly DecoderSign[], context: DecoderContext = {}, { allowDrops = false } = {}): Decoded {
  const signs = input.filter(sign => !SILENT.has(sign.label))
  if (!signs.length) return { signs: [], labels: [] }
  const options = signs.map(sign => candidatesFor(sign, allowDrops))
  // The signs a path keeps, with their readings.
  const kept = (picks: readonly Candidate[], upTo: readonly DecoderSign[]) => {
    const at = picks.map((pick, index) => index).filter(index => picks[index].decodedBy !== 'dropped')
    return { readings: at.map(index => picks[index].reading), signs: at.map(index => upTo[index]) }
  }
  type Path = { picks: Candidate[]; logp: number }
  let beam: Path[] = [{ picks: [], logp: 0 }]
  options.forEach((candidates, index) => {
    const next: (Path & { score: number })[] = []
    for (const path of beam) {
      for (const candidate of candidates) {
        const picks = [...path.picks, candidate]
        if (picks.filter(pick => pick.decodedBy === 'dropped').length > DECODER_SETTINGS.maxDrops) continue
        const logp = path.logp + candidate.logp
        const prefix = kept(picks, signs.slice(0, index + 1))
        next.push({ picks, logp, score: logp + patternScore(prefix.readings, prefix.signs, context, false) })
      }
    }
    beam = next.sort((a, b) => b.score - a.score).slice(0, DECODER_SETTINGS.beamWidth)
  })
  let best: { path: Path; labels: string[]; score: number } | null = null
  for (const path of beam) {
    const left = kept(path.picks, signs)
    if (!left.readings.length) continue // never leave out every sign
    const labels = joinLetters(left.readings, left.signs.map(sign => sign.decisionMs))
    const modelPicks = path.picks.filter(pick => pick.decodedBy === 'model').length * .01 // ties keep the model's pick
    const score = path.logp + patternScore(left.readings, left.signs, context, true) + fitScore(labels) + modelPicks
    if (!best || score > best.score) best = { path, labels, score }
  }
  return {
    signs: signs.map((sign, index) => ({ ...sign, reading: best!.path.picks[index].reading, decodedBy: best!.path.picks[index].decodedBy })),
    labels: best!.labels,
  }
}

const FAREWELL = /\b(thank|thanks|goodbye|bye|see you|salamat|paalam|ingat)\b/i

// What the conversation so far says about closing it, for a WAVE_GREETING signed alone.
export function decoderContextFrom(messages: readonly ConversationMessage[]): DecoderContext {
  const lastSigned = [...messages].reverse().find(message => message.source === 'sign')
  const signerThanked = !!lastSigned && (lastSigned.glosses?.length
    ? lastSigned.glosses[lastSigned.glosses.length - 1].label === 'THANK_YOU' : /\bthank you\W*$/i.test(lastSigned.text))
  const lastStaff = [...messages].reverse().find(message => message.source !== 'sign')
  return { signerThanked, staffFarewell: !!lastStaff && FAREWELL.test(lastStaff.text) }
}
