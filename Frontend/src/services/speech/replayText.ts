import type { ConversationMessage } from '../../types/message'
import type { SpeechLanguage } from './speechOutputSettings'
import { signsToSentence } from './signSpeech'
import { textToLabel } from '../signCorrections'

// What the Replay button on a message reads aloud: signed messages are read
// as a sentence in the speech output language (as when first spoken);
// speech and quick phrases are read as written.
export function replayText(message: Pick<ConversationMessage, 'source' | 'text'>, language: SpeechLanguage): string {
  if (message.source !== 'sign') return message.text.trim()
  return signsToSentence([textToLabel(message.text)], language) || message.text.trim()
}
