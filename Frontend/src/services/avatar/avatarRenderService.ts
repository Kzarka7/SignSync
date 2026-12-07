import { glossLabels, textToGlosses, type GlossToken } from '../signs/textToGlosses'

export interface AvatarRenderResult {
  caption: string
  // Sign labels to play, in order (each one is a sign_* animation in the avatar GLB).
  signGlossSequence: string[]
  // The same, with the words that have no sign kept in place for the caption.
  tokens: GlossToken[]
}

// The contract the avatar panel depends on for speech -> sign. Today the
// panel shows a placeholder card per sign; a real 3D player plays the
// same signGlossSequence later without changing this contract.
export interface IAvatarRenderService {
  renderSpeech(text: string): Promise<AvatarRenderResult>
}

class GlossAvatarRenderService implements IAvatarRenderService {
  async renderSpeech(text: string): Promise<AvatarRenderResult> {
    const tokens = textToGlosses(text)
    return { caption: text, signGlossSequence: glossLabels(tokens), tokens }
  }
}

export function createAvatarRenderService(): IAvatarRenderService {
  return new GlossAvatarRenderService()
}
