import type { ConversationMessage } from '../../types/message'
import type { ReadingPhase } from '../../services/liveReading'
import { isSpelled, spelledWord } from '../../services/nlp/signWords'
import ConfidenceBar from '../shared/ConfidenceBar'
import { CONFIDENCE_BAND_WORD, confidenceBand } from '../../utils/confidence'
import ReadingDots from './ReadingDots'
import { t } from '../../i18n'

const CONFIDENCE_TEXT = { sure: 'text-success-dark', unsure: 'text-amber-dark', low: 'text-danger-ink' } as const

// The glosses a signed sentence was built from, as signed (IX-2 NAME WHAT).
export function glossLine(message: ConversationMessage | undefined): string {
  return (message?.glosses ?? []).map(g => isSpelled(g.label) ? spelledWord(g.label) : g.label.replace(/_/g, ' ')).join(' ')
}

// The sign box in the Signer card. While a sign is being read (phase
// 'reading') it shows the wave dots, with the signs collected so far small
// underneath; otherwise the last finalized sentence, large, with its
// confidence and the glosses it came from.
export default function SignerCard({ phase, lastSign, pendingGlosses = [] }: {
  phase: ReadingPhase
  lastSign?: ConversationMessage
  pendingGlosses?: string[]
}) {
  const reading = phase === 'reading'
  const glosses = reading ? pendingGlosses.join(' ').replace(/_/g, ' ') : glossLine(lastSign)
  const confidence = !reading && typeof lastSign?.confidence === 'number' ? lastSign.confidence : null
  return (
    <div className="tint-card rounded-lg px-3 py-2.5" data-phase={phase}>
      {/* min height: the dots and a one-line sentence take the same room, so the card does not jump. */}
      <div className="flex min-h-9 items-center">
      {reading ? <ReadingDots />
        : (
          <p className={`font-display font-extrabold leading-tight [overflow-wrap:anywhere] line-clamp-3 ${lastSign ? 'text-2xl text-ink lg:text-3xl' : 'text-base font-normal text-text-2'}`}
            aria-label={lastSign ? t("Last sign: {sign}", { sign: lastSign.text }) : undefined}>
            {lastSign ? lastSign.text : t("No sign yet")}
          </p>
        )}
      </div>
      {confidence !== null ? (
        <>
          <ConfidenceBar value={confidence} />
          <p className={`text-sm font-semibold ${CONFIDENCE_TEXT[confidenceBand(confidence)]}`}>
            {t(CONFIDENCE_BAND_WORD[confidenceBand(confidence)])} · {Math.round(confidence)}%
          </p>
        </>
      ) : (
        <div className="mb-1.5 mt-1 h-[5px] rounded bg-surface" aria-hidden="true" />
      )}
      {glosses && <p className="mt-0.5 truncate text-xs uppercase tracking-wide text-text-2 opacity-60" data-glosses>{glosses}</p>}
    </div>
  )
}
