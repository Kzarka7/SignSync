import { Printer } from 'lucide-react'
import Button from '../shared/Button'
import { t } from '../../i18n'

interface SummaryActionsProps {
  onStartNewConversation: () => void
  onDone: () => void
  onPrint: () => void
  showConfidence: boolean
  onShowConfidenceChange: (value: boolean) => void
}

export default function SummaryActions({ onStartNewConversation, onDone, onPrint, showConfidence, onShowConfidenceChange }: SummaryActionsProps) {
  return (
    <div className="flex shrink-0 flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
      <label className="flex items-center gap-2 text-sm text-text-2 sm:mr-auto">
        <input type="checkbox" checked={showConfidence} onChange={event => onShowConfidenceChange(event.target.checked)} className="h-4 w-4" />
        {t("Include confidence scores when printing")}
      </label>
      <Button onClick={onPrint} className="min-h-12 justify-center px-5 text-base focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-signal active:scale-[0.97]">
        <Printer size={18} aria-hidden="true" />{" "}{t("Print / Save as PDF")}
      </Button>
      <Button variant="primary" onClick={onStartNewConversation} className="min-h-12 justify-center px-5 text-base focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-signal active:scale-[0.97]">
        {t("Start a new conversation")}
      </Button>
      <Button onClick={onDone} className="min-h-12 justify-center px-5 text-base focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-signal active:scale-[0.97]">{t("Back to history")}</Button>
    </div>
  )
}
