import { Hand, Keyboard, MessageSquare, Mic } from 'lucide-react'
import type { Caption } from '../../services/liveCaption'
import { t } from '../../i18n'

const ICON = { signed: Hand, spoken: Mic, typed: Keyboard, phrase: MessageSquare } as const

// The stage's subtitle bar, like captions under a stream: one line from
// whoever is talking (see services/liveCaption.ts), large enough to read
// across the counter. It repeats what the conversation log already
// announces, so it is not a live region.
export default function LiveCaption({ caption, className = '' }: { caption: Caption | null; className?: string }) {
  if (!caption) {
    return (
      <div className={`rounded-xl bg-ink/80 px-5 py-3 text-center text-base text-on-trust-soft shadow-lg ${className}`}>
        {t("Captions appear here when someone signs or speaks.")}
      </div>
    )
  }
  const Icon = ICON[caption.channel]
  return (
    <div className={`rounded-xl bg-ink/90 px-5 py-3 text-center shadow-lg ${className}`} data-speaker={caption.speaker}>
      <p className="text-xl font-semibold leading-snug xl:text-2xl text-white [overflow-wrap:anywhere]">
        <span className={`mr-2 inline-flex -translate-y-0.5 items-center gap-1.5 rounded-md px-2 py-0.5 align-middle text-sm font-semibold ${
          caption.speaker === 'signer' ? 'bg-signal text-white' : 'bg-surface text-trust'}`}>
          <Icon size={14} aria-hidden="true" />{caption.who}
        </span>
        {caption.text}
      </p>
      <p className="mt-1 text-sm text-on-trust-soft [@media(max-height:700px)]:hidden">
        {caption.live && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-success align-middle" aria-hidden="true" />}
        {caption.route}
      </p>
    </div>
  )
}
