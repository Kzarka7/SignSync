import type { ConversationMessage } from '../../types/message'
import type { ReadingPhase } from '../../services/liveReading'
import { isSpelled, spelledWord } from '../../services/nlp/signWords'
import ConfidenceBar from '../shared/ConfidenceBar'
import { CONFIDENCE_BAND_WORD, confidenceBand } from '../../utils/confidence'
import ReadingDots from './ReadingDots'
import { SIGN_CHIP } from './LiveControls'
import { t } from '../../i18n'

const CONFIDENCE_TEXT = { sure: 'text-success-dark', unsure: 'text-amber-dark', low: 'text-danger-ink' } as const

const glossText = (label: string) => isSpelled(label) ? spelledWord(label) : label.replace(/_/g, ' ')

// The glosses a signed sentence was built from, as signed (IX-2 NAME WHAT).
export function glossLine(message: ConversationMessage | undefined): string {
  return glossList(message).join(' ')
}
export const glossList = (message: ConversationMessage | undefined) => (message?.glosses ?? []).map(g => glossText(g.label))

// The sign box in the Signer card.
// While the recognizer reads (phase 'reading'): each sign so far as a chip,
// printed as before (large, bold, dark), then the wave dots for the sign on
// its way. Once the sentence is final: the sentence large, its confidence,
// and its signs as quiet chips under it (readable, not highlighted).
export default function SignerCard({ phase, lastSign, pendingGlosses = [] }: {
  phase: ReadingPhase
  lastSign?: ConversationMessage
  pendingGlosses?: string[]
}) {
  const reading = phase === 'reading'
  const confidence = !reading && typeof lastSign?.confidence === 'number' ? lastSign.confidence : null
  const finalGlosses = reading ? [] : (lastSign?.glosses ?? []).map(g => ({ text: glossText(g.label), left: g.decodedBy === 'dropped' }))
  const sentence = lastSign?.spoken?.text ?? lastSign?.text
  return (
    <div className="tint-card rounded-lg px-3 py-2.5" data-phase={phase}>
      {reading ? (
        // min height: the dots alone and a row of chips take the same room, so the card does not jump.
        <ol className="flex min-h-11 flex-wrap items-center gap-1.5" aria-label={t("Signs so far")} data-pending>
          {pendingGlosses.map((gloss, index) => (
            <li key={index} className={`${SIGN_CHIP} border-border bg-surface font-display text-xl font-extrabold tracking-wide text-ink lg:text-2xl`}>
              {glossText(gloss)}
            </li>
          ))}
          <li className="list-none"><ReadingDots /></li>
        </ol>
      ) : (
        <p className={`flex min-h-11 items-center font-display font-extrabold leading-tight [overflow-wrap:anywhere] ${lastSign ? 'text-2xl text-ink lg:text-3xl' : 'text-base font-normal text-text-2'}`}
          aria-label={lastSign ? t("Last sign: {sign}", { sign: sentence ?? '' }) : undefined}>
          <span className="line-clamp-3">{lastSign ? sentence : t("No sign yet")}</span>
        </p>
      )}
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
      {finalGlosses.length > 0 && (
        <ol className="mt-2 flex flex-wrap gap-1.5" aria-label={t("Signs in this sentence")} data-glosses>
          {finalGlosses.map((gloss, index) => (
            // A sign left out of the sentence stays visible, struck through (Correct puts it back).
            <li key={index} className={`${SIGN_CHIP} border-border bg-transparent text-text-2${gloss.left ? ' line-through decoration-2' : ''}`}
              title={gloss.left ? t("Left out of the sentence. Use Correct to put it back.") : undefined}>
              {gloss.text}{gloss.left && <span className="sr-only"> {t("(left out)")}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
