import type { GlossToken } from '../signs/textToGlosses'

// What the avatar does for one spoken message, in order: runs of signs it
// has animations for, and fingerspelled words (names) shown letter by letter.
// Words with no sign are skipped (they stay visible as dashed chips).
export type AvatarSegment =
  | { kind: 'signs'; labels: string[]; offset: number } // offset = index of the first sign in signGlossSequence
  | { kind: 'letters'; letters: string[]; token: number } // token = index in the token list (chip highlight)

// How long each fingerspelled letter is shown at 1x when there is no letter animation.
export const LETTER_MS = 650

export function avatarSegments(tokens: readonly GlossToken[]): AvatarSegment[] {
  const segments: AvatarSegment[] = []
  let signCount = 0
  tokens.forEach((token, index) => {
    if (token.kind === 'sign') {
      const last = segments[segments.length - 1]
      if (last?.kind === 'signs') last.labels.push(token.label)
      else segments.push({ kind: 'signs', labels: [token.label], offset: signCount })
      signCount++
    } else if (token.kind === 'fingerspell') {
      const letters = [...token.text.toUpperCase()].filter(ch => /\p{L}/u.test(ch))
      if (letters.length) segments.push({ kind: 'letters', letters, token: index })
    }
  })
  return segments
}
