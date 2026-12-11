import { ReactNode, useEffect, useState } from 'react'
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
  const [fullscreen, setFullscreen] = useState(() => !!document.fullscreenElement)
  useEffect(() => {
    const update = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.().catch(() => undefined)
  }

  function handleEnd() {
    if (document.fullscreenElement) void document.exitFullscreen()
    endSession() // stops + clears the persisted timer
    onEnd() // sends the WS control message + resets Session Setup gate
  }

  const dot = recognition.running ? 'bg-success' : recognition.starting ? 'bg-amber' : 'bg-text-2'
  const type = t(CONVERSATION_TYPE_LABELS[conversationType])
  return (
    <header className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl2 bg-surface px-3 py-2 shadow-lg sm:px-4 ${className}`}>
      {/* Who and how long: the session name over one quiet line of facts. */}
      <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
        <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-sm font-bold uppercase tracking-wide text-white sm:inline-flex">
          <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />{t("Live")}
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-display text-lg font-bold leading-tight tracking-tight text-ink xl:text-xl" title={sessionName || undefined}>
            {sessionName || t("Untitled session")}
          </h1>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-text-2">
            {!sessionName.startsWith(type) && <span>{type}</span>}
            <span className="inline-flex items-center gap-1 font-mono tabular-nums" aria-label={t("Time since the conversation began")}>
              <Clock size={13} aria-hidden="true" />{formatElapsedTime(elapsedSeconds)}
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5" role="status">
              <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
              <span className="truncate">{recognition.running ? t('Recognizing · {model}', { model: recognition.label }) : recognition.starting ? t("Starting recognition…") : t("Recognition stopped")}</span>
            </span>
          </p>
        </div>
      </div>
      {/* Page-wide controls (recognition mode), then the way out. */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {children}
        {extra}
        {onExport && (
          <Button size="sm" onClick={onExport}>
            <Download size={16} aria-hidden="true" />
            {t("Export JSON")}
          </Button>
        )}
        <Button size="sm" onClick={toggleFullscreen} aria-pressed={fullscreen}
          aria-label={fullscreen ? t("Exit full screen") : t("Full screen")} title={fullscreen ? t("Exit full screen") : t("Full screen")}>
          {fullscreen ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}
        </Button>
        <Button variant="danger" onClick={handleEnd} aria-label={t("End conversation")}>
          <LogOut size={16} aria-hidden="true" />
          <span className="hidden xl:inline">{t("End conversation")}</span>
          <span className="xl:hidden" aria-hidden="true">{t("End")}</span>
        </Button>
      </div>
    </header>
  )
}
