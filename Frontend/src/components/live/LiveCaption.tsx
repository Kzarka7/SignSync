import { Hand, Keyboard, MessageSquare, Mic } from 'lucide-react'
import type { Caption } from '../../services/liveCaption'
import { t } from '../../i18n'

const ICON = { signed: Hand, spoken: Mic, typed: Keyboard, phrase: MessageSquare } as const

const Dot = () => <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-success align-middle" aria-hidden="true" />

// The stage's subtitle bar, like captions under a stream: the last finalized
// line from either side (see services/liveCaption.ts), large enough to read
// across the counter. The line under it is the live status
// (services/liveReading.ts): what the recognizer or the microphone is doing
// now, before anything is finalized. The text repeats what the conversation
// log already announces, so only the status is a live region.
export default function LiveCaption({ caption, status = null, className = '' }: { caption: Caption | null; status?: string | null; className?: string }) {
  if (!caption) {
    return (
      <div className={`rounded-xl border border-white/15 bg-ink/80 px-3 py-2 text-center text-base lg:px-5 lg:py-3 lg:text-lg shadow-lg ${status ? 'text-white' : 'text-on-trust-soft'} ${className}`}>
        <span role="status">{status ? <><Dot />{status}</> : t("Captions appear here when someone signs or speaks.")}</span>
      </div>
    )
  }
  const Icon = ICON[caption.channel]
  return (
    <div className={`rounded-xl border border-white/15 bg-ink/90 px-3 py-2 text-center shadow-lg lg:px-5 lg:py-3 ${className}`} data-speaker={caption.speaker}>
      <p className="text-lg font-semibold leading-snug md:text-xl lg:text-2xl xl:text-3xl text-white [overflow-wrap:anywhere]">
        <span className={`mr-2 inline-flex -translate-y-0.5 items-center gap-1.5 rounded-md px-2 py-0.5 align-middle text-sm font-semibold ${
          caption.speaker === 'signer' ? 'bg-signal text-white' : 'bg-surface text-trust'}`}>
          <Icon size={14} aria-hidden="true" />{caption.who}
        </span>
        {caption.text}
      </p>
      <p className="mt-1 text-sm text-on-trust-soft lg:text-base [@media(max-height:700px)]:hidden" role="status">
        {status ? <><Dot />{status}</> : caption.route}
      </p>
    </div>
  )
}
