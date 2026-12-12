import Button from '../shared/Button'
import { t } from '../../i18n'

interface SummaryActionsProps {
  onStartNewConversation: () => void
  onDone: () => void
}

// No print here: the school's hardware has no printer.
export default function SummaryActions({ onStartNewConversation, onDone }: SummaryActionsProps) {
  return (
    <div className="mt-5 flex shrink-0 flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
      <Button variant="primary" onClick={onStartNewConversation} size="lg" className="justify-center">
        {t("Start a new conversation")}
      </Button>
      <Button onClick={onDone} size="lg" className="justify-center">{t("Back to history")}</Button>
    </div>
  )
}
