import type { ConversationMessage } from '../types/message'
import { phraseText, t } from '../i18n'

export interface CaptionInput {
  // The last finalized message: a signed sentence, a quick phrase, speech-to-text or a typed reply.
  lastMessage?: ConversationMessage
  // The sign the avatar is playing for staff's last message.
  avatarSign?: string | null
  // Now, in ms; with holdMs the caption clears once the message is older than that.
  now?: number
  holdMs?: number
}

// How long the last caption stays when nothing new is finalized.
export const CAPTION_HOLD_MS = 12_000

export interface Caption {
  speaker: 'signer' | 'staff'
  channel: 'signed' | 'spoken' | 'typed' | 'phrase'
  who: string
  text: string
  // Where the words go: shown as text and spoken, or signed by the avatar.
  route: string
  live: boolean
}

// The Live stage subtitle shows only finalized text: the last message
// either side sent (signed sentence, quick phrase, speech-to-text or typed
// reply). It changes only when a new one is finalized and clears after
// CAPTION_HOLD_MS. What is happening before that (reading signs, hearing
// staff) goes on the status line instead (liveReading.liveStatus).
export function pickCaption({ lastMessage, avatarSign, now, holdMs = CAPTION_HOLD_MS }: CaptionInput): Caption | null {
  if (!lastMessage) return null
  if (now !== undefined) {
    const at = Date.parse(lastMessage.timestamp)
    if (Number.isFinite(at) && now - at > holdMs) return null
  }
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
