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
  // When the message was printed again (a replay), in ms: the hold counts from here.
  shownAt?: number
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
export function pickCaption({ lastMessage, avatarSign, now, holdMs = CAPTION_HOLD_MS, shownAt }: CaptionInput): Caption | null {
  if (!lastMessage) return null
  if (now !== undefined) {
    const at = Date.parse(lastMessage.timestamp)
    const from = Math.max(Number.isFinite(at) ? at : -Infinity, shownAt ?? -Infinity)
    if (Number.isFinite(from) && now - from > holdMs) return null
  }
  if (lastMessage.source === 'sign') {
    return { speaker: 'signer', channel: 'signed', who: t('Signer'), text: lastMessage.spoken?.text ?? lastMessage.text, route: t('Signed · shown as text and spoken'), live: false }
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

// What a finalized message sounds like when read aloud, and in which
// language: a signed sentence in its spoken wording, a quick phrase in the
// reply language it was sent in, speech or a typed reply as written (in the
// microphone language, `staffLanguage`).
export function messageSpeech(message: ConversationMessage, staffLanguage: 'en' | 'fil'): { text: string; language: 'en' | 'fil' } {
  if (message.source === 'sign') return message.spoken ?? { text: message.text, language: 'en' }
  if (message.source === 'phrase') return { text: phraseText(message.text, message.language), language: message.language ?? 'en' }
  return { text: message.text, language: staffLanguage }
}

// The message a replay of the voice belongs to: the newest one that reads as
// what was last spoken (so the subtitle prints it again), else none.
export function messageForSpoken(messages: readonly ConversationMessage[], spokenText: string | undefined, staffLanguage: 'en' | 'fil') {
  if (!spokenText) return undefined
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messageSpeech(messages[i], staffLanguage).text.trim() === spokenText.trim()) return messages[i]
  }
  return undefined
}

export interface CaptionReplay { message: ConversationMessage; at: number }

// The message the subtitle shows: a replayed one (printed again at `at`)
// until a newer message is finalized, else the last message.
export function captionSource(lastMessage: ConversationMessage | undefined, replay: CaptionReplay | null): { message?: ConversationMessage; shownAt?: number } {
  const lastAt = lastMessage ? Date.parse(lastMessage.timestamp) : -Infinity
  if (replay && !(lastAt > replay.at)) return { message: replay.message, shownAt: replay.at }
  return { message: lastMessage }
}

// Staff messages (speech, typed replies, quick phrases) not yet read aloud,
// oldest first; marks them as seen. `seen` starts with the messages already
// there when Live opened, so coming back to Live does not read old ones again.
export function unspokenStaffMessages(messages: readonly ConversationMessage[], seen: Set<string>): ConversationMessage[] {
  const fresh = messages.filter(message => !seen.has(message.id))
  for (const message of fresh) seen.add(message.id)
  return fresh.filter(message => message.source !== 'sign')
}
