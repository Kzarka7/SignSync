import { ReactNode, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import ConfirmDialog from '../shared/ConfirmDialog'
import { exitStageFullscreen, toggleStageFullscreen, useExitStageFullscreenOnLeave, useStageFullscreen } from '../../hooks/useStageFullscreen'
import { Clock, Download, LogOut, Maximize, Minimize, Settings } from 'lucide-react'
import Button from '../shared/Button'
import { useSessionStore } from '../../store/sessionStore'
import { useSessionSetupStore } from '../../store/sessionSetupStore'
import { CONVERSATION_TYPE_LABELS } from '../../types/conversation'
import { formatElapsedTime } from '../../utils/time'
import { t } from '../../i18n'

interface LiveTopbarProps {
  onEnd: () => void
  // Developer mode only (finding L14): a JSON export is not a mid-conversation task.
  // The only export in Live: the conversation with the latest recognition run (services/liveExport.ts).
  onExport?: () => void
  // Sign recognition state, so the status never claims detection that isn't running.
  recognition: { running: boolean; starting: boolean; label: string }
  // Page-wide controls (recognition mode, speak aloud), placed before End.
  children?: ReactNode
  // Placed after the page controls (Live: the Conversation / Sign recognition jump).
  extra?: ReactNode
  // Opens Live settings (languages, reading aloud, speeds), left of full screen.
  onSettings?: () => void
  className?: string
}

export default function LiveTopbar({ onEnd, onExport, recognition, children, extra, onSettings, className = '' }: LiveTopbarProps) {
  const { elapsedSeconds, tick, endSession } = useSessionStore()
  const { conversationType, sessionName } = useSessionSetupStore()

  useEffect(() => {
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [tick])

  // Full screen hides the sidebar too (App.tsx), so the stage gets the whole screen.
  const fullscreen = useStageFullscreen()
  const [confirmEnd, setConfirmEnd] = useState(false)
  // Leaving Live ends full screen, so other pages get their sidebar back.
  useExitStageFullscreenOnLeave()

  function handleEnd() {
    exitStageFullscreen()
    endSession() // stops + clears the persisted timer
    onEnd() // sends the WS control message + resets Session Setup gate
  }

  const dot = recognition.running ? 'bg-success' : recognition.starting ? 'bg-amber' : 'bg-text-2'
  const type = t(CONVERSATION_TYPE_LABELS[conversationType])
  return (
    <header className={`flex items-center gap-x-4 stage-panel rounded-xl px-3 py-2 sm:px-2.5 ${className}`}>
      {/* One row: the session name, then type · time · recognition state.
          The facts drop out from the right edge first on narrow windows. */}
      <div className="flex min-w-0 flex-1 items-center gap-x-4 whitespace-nowrap">
        <h1 className="min-w-0 truncate font-display text-lg font-bold tracking-tight text-ink xl:text-xl" title={sessionName || undefined}>
          {sessionName || t("Untitled session")}
        </h1>
        {!sessionName.startsWith(type) && <span className="hidden text-sm text-text-2 xl:inline">{type}</span>}
        <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums text-ink" aria-label={t("Time since the conversation began")}>
          <Clock aria-hidden="true" className="icon-16" />{formatElapsedTime(elapsedSeconds)}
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
        {onSettings && (
          <Button size="sm" className="icon-btn" onClick={onSettings} aria-haspopup="dialog" aria-label={t("Live settings")} title={t("Live settings")}>
            {/* A touch lighter than the other Live icons (2.25). */}
            <Settings size={16} aria-hidden="true" style={{ strokeWidth: 2 }} />
          </Button>
        )}
        <Button size="sm" className="icon-btn" onClick={toggleStageFullscreen} aria-pressed={fullscreen}
          aria-label={fullscreen ? t("Exit full screen") : t("Full screen")} title={fullscreen ? t("Exit full screen") : t("Full screen")}>
          {fullscreen ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}
        </Button>
        {/* Developer export sits with End: both close out the session's data. */}
        {onExport && (
          <Button size="sm" variant="primary" className="icon-btn" onClick={onExport} aria-label={t("Export conversation and diagnostics")} title={t("Export conversation and diagnostics")}>
            <Download size={16} aria-hidden="true" />
          </Button>
        )}
        <Button variant="danger-solid" onClick={() => setConfirmEnd(true)} aria-label={t("End conversation")}>
          <LogOut size={16} aria-hidden="true" />
          <span className="hidden xl:inline">{t("End conversation")}</span>
          <span className="xl:hidden" aria-hidden="true">{t("End")}</span>
        </Button>
      </div>
      {/* Ending saves and leaves the conversation, so it asks first. Portalled
          to <body>: the topbar's backdrop blur would otherwise trap the
          fixed overlay inside the bar. */}
      {confirmEnd && createPortal(
        <ConfirmDialog title={t("End this conversation?")} confirmLabel={t("End conversation")} cancelLabel={t("Keep talking")}
          onCancel={() => setConfirmEnd(false)} onConfirm={() => { setConfirmEnd(false); handleEnd() }}>
          {t("The conversation is saved to History and recognition stops. You can't continue it afterwards.")}
        </ConfirmDialog>,
        document.body,
      )}
    </header>
  )
}
