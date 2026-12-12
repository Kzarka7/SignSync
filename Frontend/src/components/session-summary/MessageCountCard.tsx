import { MessageSquareText } from 'lucide-react'
import Card from '../shared/Card'
import { t } from '../../i18n'

interface MessageCountCardProps {
  messageCount: number
  className?: string
}

export default function MessageCountCard({ messageCount, className }: MessageCountCardProps) {
  return (
    <Card className={`tint-card border-border p-5 ${className ?? ''}`}>
      <div className='flex items-center gap-3'>
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-success-light text-success-dark" aria-hidden="true"><MessageSquareText size={20} /></span>
        <div className="text-base font-semibold text-text-2">{t("Messages")}</div>
      </div>
      <div className="mt-1 font-display text-3xl font-bold tabular-nums tracking-tight text-ink">{messageCount}</div>
    </Card>
  )
}
