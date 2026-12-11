import { ReactNode, useEffect } from 'react'
import { exitStageFullscreen, toggleStageFullscreen, useStageFullscreen } from '../../hooks/useStageFullscreen'
import { Clock, Download, LogOut, Maximize, Minimize } from 'lucide-react'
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
  // Placed after the page controls (Live: the Conversation / Sign recognition jump).
  extra?: ReactNode
  className?: string
}

export default function LiveTopbar({ onEnd, onExport, recognition, children, extra, className = '' }: LiveTopbarProps) {
  const { elapsedSeconds, tick, endSession } = useSessionStore()
  const { conversationType, sessionName } = useSessionSetupStore()

  useEffect(() => {
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [tick])

  // Full screen hides the sidebar too (App.tsx), so the stage gets the whole screen.
  const fullscreen = useStageFullscreen()
  // Leaving Live ends full screen, so other pages get their sidebar back.
  useEffect(() => exitStageFullscreen, [])

  function handleEnd() {
    exitStageFullscreen()
    endSession() // stops + clears the persisted timer
    onEnd() // sends the WS control message + resets Session Setup gate
  }

  const dot = recognition.running ? 'bg-success' : recognition.starting ? 'bg-amber' : 'bg-text-2'
  const type = t(CONVERSATION_TYPE_LABELS[conversationType])
  return (
    <header className={`flex items-center gap-x-4 stage-panel rounded-xl2 px-3 py-2 sm:px-4 ${className}`}>
      {/* One row: the session name, then type · time · recognition state.
          The facts drop out from the right edge first on narrow windows. */}
      <div className="flex min-w-0 flex-1 items-center gap-x-4 whitespace-nowrap">
        <h1 className="min-w-0 truncate font-display text-lg font-bold tracking-tight text-ink xl:text-xl" title={sessionName || undefined}>
          {sessionName || t("Untitled session")}
        </h1>
        {!sessionName.startsWith(type) && <span className="hidden text-sm text-text-2 xl:inline">{type}</span>}
        <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums text-ink" aria-label={t("Time since the conversation began")}>
          <Clock aria-hidden="true" />{formatElapsedTime(elapsedSeconds)}
        </span>
        <span className="hidden min-w-0 items-center gap-1.5 text-sm text-text-2 lg:inline-flex" role="status">
          <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
          <span className="truncate">{recognition.running ? t('Recognizing · {model}', { model: recognition.label }) : recognition.starting ? t("Starting recognition…") : t("Recognition stopped")}</span>
        </span>
      </div>
      {/* Page-wide controls (recognition mode), then the way out. */}
      <div className="flex shrink-0 items-center justify-end gap-2">
        {children}
        {extra}
        {onExport && (
          <Button size="sm" className="icon-btn" onClick={onExport} aria-label={t("Export JSON")} title={t("Export JSON")}>
            <Download size={16} aria-hidden="true" />
          </Button>
        )}
        <Button size="sm" className="icon-btn" onClick={toggleStageFullscreen} aria-pressed={fullscreen}
          aria-label={fullscreen ? t("Exit full screen") : t("Full screen")} title={fullscreen ? t("Exit full screen") : t("Full screen")}>
          {fullscreen ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}
        </Button>
        <Button variant="danger-solid" onClick={handleEnd} aria-label={t("End conversation")}>
          <LogOut size={16} aria-hidden="true" />
          <span className="hidden xl:inline">{t("End conversation")}</span>
          <span className="xl:hidden" aria-hidden="true">{t("End")}</span>
        </Button>
      </div>
    </header>
  )
}
