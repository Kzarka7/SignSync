import type { GlossToken } from '../signs/textToGlosses'

// What the avatar does for one spoken message, in order: the signs and the
// letters of fingerspelled words (names). Words with no sign are skipped
// (they stay visible as dashed chips).
export type AvatarItem =
  | { kind: 'sign'; label: string; sign: number } // sign = index in signGlossSequence (caption highlight)
  | { kind: 'letter'; label: string; token: number; index: number } // label = the letter; token = its chip, index = letter in it

// Items grouped for playback: a run of items the 3D avatar has clips for
// plays as one chained sequence (signs and letters flow into each other via
// the clip leads); items with no clip are shown on a timer instead (sign
// cards, or the letter over a resting avatar), never covered by another clip.
export type AvatarSegment =
  | { kind: 'clips'; items: AvatarItem[] }
  | { kind: 'timed'; items: AvatarItem[] }

// How long each fingerspelled letter is shown at 1x when it has no animation.
export const LETTER_MS = 650

export function avatarItems(tokens: readonly GlossToken[]): AvatarItem[] {
  const items: AvatarItem[] = []
  let signCount = 0
  tokens.forEach((token, index) => {
    if (token.kind === 'sign') items.push({ kind: 'sign', label: token.label, sign: signCount++ })
    else if (token.kind === 'fingerspell') {
      // Same characters, in the same order, as the chip shows (textToGlosses keeps letters only, upper case).
      ;[...token.text].forEach((ch, i) => {
        const letter = ch.toUpperCase()
        if (/\p{L}/u.test(letter)) items.push({ kind: 'letter', label: letter, token: index, index: i })
      })
    }
  })
  return items
}

/** hasClip: the 3D avatar's clip lookup, or undefined when there is no 3D avatar (everything timed). */
export function avatarSegments(tokens: readonly GlossToken[], hasClip?: (label: string) => boolean): AvatarSegment[] {
  const segments: AvatarSegment[] = []
  for (const item of avatarItems(tokens)) {
    const kind = hasClip?.(item.label) ? 'clips' : 'timed'
    const last = segments[segments.length - 1]
    if (last?.kind === kind) last.items.push(item)
    else segments.push({ kind, items: [item] })
  }
  return segments
}
