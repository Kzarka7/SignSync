import { Target } from 'lucide-react'
import Card from '../shared/Card'
import Badge from '../shared/Badge'
import { ConfidenceBreakdown, ConfidenceCategory } from '../../types/message'
import { CONFIDENCE_BAND_TONE, CONFIDENCE_BAND_WORD, CONFIDENCE_CATEGORY_LABELS, confidenceBand } from '../../utils/confidence'
import { t } from '../../i18n'

interface ConfidenceCardProps {
  avgConfidence: number | null
  categoryAverages: ConfidenceBreakdown
  className?: string
}

// The owner's design: on the left the icon and CONFIDENCE label over the
// overall figure and its band badge; a visible vertical line; on the right
// one soft row per recognition type with its value. Side by side once the
// card is wide enough (container query), stacked otherwise.
export default function ConfidenceCard({ avgConfidence, categoryAverages, className }: ConfidenceCardProps) {
  const categories = Object.entries(categoryAverages) as [ConfidenceCategory, number][]
  const band = avgConfidence !== null ? confidenceBand(avgConfidence) : null

  return (
    <Card className={`border-border p-5 shadow-sm [container-type:inline-size] ${className ?? ''}`}>
      <div className="grid gap-4 [@container(min-width:26rem)]:grid-cols-[auto_1px_minmax(0,1fr)] [@container(min-width:26rem)]:gap-5">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-success-light text-success-dark" aria-hidden="true">
              <Target size={22} />
            </span>
            <span className="text-sm font-bold uppercase tracking-wide text-text-2">{t("Confidence")}</span>
          </div>
          {avgConfidence !== null && band ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="flex items-baseline gap-1">
                <span className="text-4xl font-bold tracking-tight text-ink tabular-nums">{avgConfidence}</span>
                <span className="text-xl font-bold text-text-2">%</span>
              </span>
              <Badge tone={CONFIDENCE_BAND_TONE[band]}>{t(CONFIDENCE_BAND_WORD[band])} · {t("Overall")}</Badge>
            </div>
          ) : (
            <p className="mt-2 text-base text-text-2">{t("No confidence score was recorded.")}</p>
          )}
        </div>

        {/* The vertical line between the two halves (a horizontal one when stacked). */}
        <div className="h-px bg-border [@container(min-width:26rem)]:h-auto [@container(min-width:26rem)]:w-px" aria-hidden="true" />

        <div className="flex min-w-0 flex-col justify-center gap-2.5">
          {categories.length > 0 ? categories.map(([category, value]) => (
            <div key={category} className="flex items-center justify-between gap-3 rounded-lg bg-sky px-3.5 py-2.5 text-base">
              <span className="min-w-0 text-text-2">{t(CONFIDENCE_CATEGORY_LABELS[category])}</span>
              <span className="shrink-0 font-semibold text-ink tabular-nums">{value}%</span>
            </div>
          )) : (
            <p className="text-base text-text-2">{t("No breakdown for this session.")}</p>
          )}
        </div>
      </div>
    </Card>
  )
}
