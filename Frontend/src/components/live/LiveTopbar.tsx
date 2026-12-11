import { ReactNode, useEffect } from 'react'
import { Download } from 'lucide-react'
import Button from '../shared/Button'
import { useSessionStore } from '../../store/sessionStore'
import { useSessionSetupStore } from '../../store/sessionSetupStore'
import { CONVERSATION_TYPE_LABELS } from '../../types/conversation'
import { formatElapsedTime } from '../../utils/time'
import { t } from '../../i18n'

interface LiveTopbarProps {
  onEnd: () => void
  // Developer mode only (finding L14): a JSON export is not a mid-conversation task.
  onExport?: () => void
  // Sign recognition state, so the status never claims detection that isn't running.
  recognition: { running: boolean; starting: boolean; label: string }
  // Page-wide controls (recognition mode, speak aloud), placed before End.
  children?: ReactNode
  className?: string
}

export default function LiveTopbar({ onEnd, onExport, recognition, children, className = '' }: LiveTopbarProps) {
  const { elapsedSeconds, tick, endSession } = useSessionStore()
  const { conversationType, sessionName } = useSessionSetupStore()

  useEffect(() => {
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [tick])

  function handleEnd() {
    endSession() // stops + clears the persisted timer
    onEnd() // sends the WS control message + resets Session Setup gate
  }

  const dot = recognition.running ? 'bg-success' : recognition.starting ? 'bg-amber' : 'bg-text-2'
  return (
    <header className={`flex flex-wrap items-center justify-between gap-3 rounded-xl2 border border-border bg-surface px-4 py-3 sm:px-5 [@media(max-height:760px)]:py-2 ${className}`}>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="min-w-0 font-display text-xl font-bold xl:text-2xl tracking-tight text-ink [overflow-wrap:anywhere]">
          {sessionName || t("Untitled session")}
        </h1>
        {!sessionName.startsWith(t(CONVERSATION_TYPE_LABELS[conversationType])) && (
          <span className="text-base text-text-2">{t(CONVERSATION_TYPE_LABELS[conversationType])}</span>
        )}
        <span className="font-mono text-base tabular-nums text-text-2" aria-label={t("Time since the conversation began")}>{formatElapsedTime(elapsedSeconds)}</span>
        <span className="hidden items-center gap-1.5 text-base text-text-2 lg:flex" role="status">
          <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
          {recognition.running ? t('Recognizing · {model}', { model: recognition.label }) : recognition.starting ? t("Starting recognition…") : t("Recognition stopped")}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {children}
        {onExport && (
          <Button size="sm" onClick={onExport}>
            <Download size={16} aria-hidden="true" />
            {t("Export JSON")}
          </Button>
        )}
        <Button variant="danger" onClick={handleEnd}>
          {t("End conversation")}
        </Button>
      </div>
    </header>
  )
}
