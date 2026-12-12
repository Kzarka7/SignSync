import { AlertTriangle, CheckCircle2, Target, XCircle } from 'lucide-react'
import Card from '../shared/Card'
import Badge from '../shared/Badge'
import { ConfidenceBreakdown, ConfidenceCategory } from '../../types/message'
import { CONFIDENCE_BAND_TONE, CONFIDENCE_BAND_WORD, CONFIDENCE_CATEGORY_LABELS, confidenceBand, type ConfidenceBand } from '../../utils/confidence'
import { t } from '../../i18n'

interface ConfidenceCardProps {
  avgConfidence: number | null
  categoryAverages: ConfidenceBreakdown
  className?: string
}

// The owner's layout: on the left, two boxes stacked (what this is, then the
// overall figure with its band); a divider; on the right, one row per
// recognition type with its value at the end. Stacks below 640 px.
const BAND_LOOK: Record<ConfidenceBand, { icon: typeof CheckCircle2; tile: string }> = {
  sure: { icon: CheckCircle2, tile: 'border-success/40 bg-success-light text-success-dark' },
  unsure: { icon: AlertTriangle, tile: 'border-amber/40 bg-amber-light text-amber-dark' },
  low: { icon: XCircle, tile: 'border-danger-border bg-danger-light text-danger' },
}

const box = 'flex items-center gap-3 rounded-xl border border-border bg-surface p-3'
const tile = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border'

export default function ConfidenceCard({ avgConfidence, categoryAverages, className }: ConfidenceCardProps) {
  const band = avgConfidence !== null ? confidenceBand(avgConfidence) : null
  const look = band ? BAND_LOOK[band] : null
  const categories = Object.entries(categoryAverages) as [ConfidenceCategory, number][]

  return (
    <Card className={`border-border p-4 shadow-sm [container-type:inline-size] ${className ?? ''}`}>
      {/* Side by side once the card itself is wide enough (a container query, not the window width). */}
      <div className="grid gap-4 [@container(min-width:28rem)]:grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <div className={box}>
            <span className={`${tile} border-success/40 bg-success-light text-success-dark`} aria-hidden="true"><Target size={20} /></span>
            <div className="min-w-0">
              <div className="text-base font-semibold text-ink">{t("Confidence")}</div>
              <div className="text-sm text-text-2">{t("Average for the whole session")}</div>
            </div>
          </div>
          <div className={box}>
            {avgConfidence !== null && look && band ? (
              <>
                <span className={`${tile} ${look.tile}`} aria-hidden="true"><look.icon size={20} /></span>
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="text-3xl font-bold tracking-tight text-ink tabular-nums">{avgConfidence}<span className="text-xl text-text-2">%</span></span>
                  <Badge tone={CONFIDENCE_BAND_TONE[band]}>{t(CONFIDENCE_BAND_WORD[band])} · {t("Overall")}</Badge>
                </div>
              </>
            ) : (
              <p className="text-base text-text-2">{t("No confidence score was recorded.")}</p>
            )}
          </div>
        </div>

        <div className="hidden bg-border [@container(min-width:28rem)]:block" aria-hidden="true" />

        <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-sky/60 p-3">
          {categories.length > 0 ? categories.map(([category, value]) => (
            <div key={category} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2">
              <span className="min-w-0 text-base text-text-2">{t(CONFIDENCE_CATEGORY_LABELS[category])}</span>
              <span className="shrink-0 rounded-md bg-signal-light px-2 py-0.5 text-base font-semibold text-signal-ink tabular-nums">{value}%</span>
            </div>
          )) : (
            <p className="px-1 py-2 text-base text-text-2">{t("No breakdown for this session.")}</p>
          )}
        </div>
      </div>
    </Card>
  )
}
