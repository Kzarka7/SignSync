import { Clock3 } from 'lucide-react'
import Card from '../shared/Card'
import { t } from '../../i18n'

interface DurationCardProps {
  durationLabel: string
  className?: string
}

export default function DurationCard({ durationLabel, className }: DurationCardProps) {
  return (
    <Card className={`tint-card border-border p-5 ${className ?? ''}`}>
      <div className='flex items-center gap-3'>
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-signal-light text-signal" aria-hidden="true"><Clock3 size={20} /></span>
        <div className="text-base font-semibold text-text-2">{t("Duration")}</div>
      </div>
      <div className="mt-1 font-display text-3xl font-bold tabular-nums tracking-tight text-ink">{durationLabel}</div>
    </Card>
  )
}
