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

// Overall confidence is the primary/highlighted metric here - a large
// figure, not just a small badge like the History list's row-level
// confidence - with the per-category breakdown (Sign recognition/Speech
// recognition/Translation) underneath.
export default function ConfidenceCard({ avgConfidence, categoryAverages, className }: ConfidenceCardProps) {
  return (
    <Card className={`border-border p-5 shadow-sm ${className ?? ''}`}>
      <div className='flex items-center gap-3'>
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-success-light text-success-dark" aria-hidden="true"><Target size={20} /></span>
        <div className="text-base font-semibold text-text-2">{t("Confidence")}</div>
      </div>
      {avgConfidence !== null ? (
        // Overall on the left, each recognition type beside it on the right (wraps under it when narrow).
        <div className="mt-2 flex flex-wrap items-start gap-x-5 gap-y-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-bold tracking-tight text-ink tabular-nums">{avgConfidence}</span>
              <span className="text-xl font-bold text-text-2">%</span>
            </div>
            <Badge tone={CONFIDENCE_BAND_TONE[confidenceBand(avgConfidence)]} className="w-fit">{t(CONFIDENCE_BAND_WORD[confidenceBand(avgConfidence)])} · {t("Overall")}</Badge>
          </div>
          {Object.keys(categoryAverages).length > 0 && (
            <div className="flex min-w-[12rem] flex-1 flex-col gap-2">
              {(Object.entries(categoryAverages) as [ConfidenceCategory, number][]).map(
                ([category, value]) => (
                  <div key={category} className="flex justify-between gap-3 rounded-lg bg-sky px-2.5 py-2 text-base text-text-2">
                    <span>{t(CONFIDENCE_CATEGORY_LABELS[category])}</span>
                    <span className="font-semibold text-ink">{value}%</span>
                  </div>
                ),
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-2 text-base text-text-2">{t("No confidence score was recorded.")}</div>
      )}
    </Card>
  )
}
