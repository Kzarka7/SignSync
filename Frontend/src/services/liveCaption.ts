import type { ConversationMessage } from '../types/message'
import { phraseText, t } from '../i18n'

export interface CaptionInput {
  // Staff speaking now: what the microphone hears so far.
  staffTranscript?: string
  // Signer signing now: the sentence being built, or the signs so far.
  signerSentence?: string | null
  signerGlosses?: string[]
  // The sign the avatar is playing for staff's last message.
  avatarSign?: string | null
  lastMessage?: ConversationMessage
}

export interface Caption {
  speaker: 'signer' | 'staff'
  channel: 'signed' | 'spoken' | 'typed' | 'phrase'
  who: string
  text: string
  // Where the words go: shown as text and spoken, or signed by the avatar.
  route: string
  live: boolean
}

// The Live stage caption shows whoever is talking now: staff speaking first
// (the microphone is open), then the signer signing, then the last message
// either of them sent. Signs become text and speech; staff's words become
// avatar signing.
export function pickCaption({ staffTranscript, signerSentence, signerGlosses = [], avatarSign, lastMessage }: CaptionInput): Caption | null {
  if (staffTranscript?.trim()) {
    return { speaker: 'staff', channel: 'spoken', who: t('Staff'), text: staffTranscript.trim(), route: t('Speaking · the avatar will sign it'), live: true }
  }
  if (signerGlosses.length > 0) {
    return {
      speaker: 'signer', channel: 'signed', who: t('Signer'), live: true,
      text: signerSentence ?? signerGlosses.join(' ').replace(/_/g, ' '),
      route: signerSentence ? t('Signing · shown as text and spoken') : t('Signing · the sentence forms when they pause'),
    }
  }
  if (!lastMessage) return null
  if (lastMessage.source === 'sign') {
    return { speaker: 'signer', channel: 'signed', who: t('Signer'), text: lastMessage.text, route: t('Signed · shown as text and spoken'), live: false }
  }
  const signing = avatarSign ? t('Avatar signing {sign}', { sign: avatarSign.replace(/_/g, ' ') }) : t('Signed by the avatar')
  if (lastMessage.source === 'phrase') {
    return { speaker: 'staff', channel: 'phrase', who: t('Staff'), text: phraseText(lastMessage.text, lastMessage.language), route: `${t('Quick phrase')} · ${signing}`, live: false }
  }
  return {
    speaker: 'staff', channel: lastMessage.typed ? 'typed' : 'spoken', who: t('Staff'), text: lastMessage.text, live: false,
    route: `${lastMessage.typed ? t('Typed') : t('Spoken')} · ${signing}`,
  }
}
