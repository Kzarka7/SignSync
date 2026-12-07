import { useEffect } from 'react'
import { Download } from 'lucide-react'
import Button from '../shared/Button'
import StatusPill from '../shared/StatusPill'
import { useSessionStore } from '../../store/sessionStore'
import { useSessionSetupStore } from '../../store/sessionSetupStore'
import { CONVERSATION_TYPE_LABELS } from '../../types/conversation'
import { formatElapsedTime } from '../../utils/time'
import { t } from '../../i18n'

interface LiveTopbarProps {
  onEnd: () => void
  onExport: () => void
  // Sign recognition state, so the pill never claims detection that isn't running.
  recognition: { running: boolean; starting: boolean; label: string }
}

export default function LiveTopbar({ onEnd, onExport, recognition }: LiveTopbarProps) {
  const { elapsedSeconds, tick, endSession } = useSessionStore()
  const { conversationType, sessionName  } = useSessionSetupStore()

  useEffect(() => {
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [tick])

  function handleEnd() {
    endSession() // stops + clears the persisted timer
    onEnd() // sends the WS control message + resets Session Setup gate
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-border rounded-xl2 px-4.5 py-3 mb-4" style={{ padding: '12px 18px' }}>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <span className="text-lg font-bold text-text-1 capitalize tracking-wide self-center whitespace-nowrap">
          {sessionName || t("Untitled session")}
        </span>
        –
        <span className="text-sm font-medium text-text-2 tracking-wide self-center whitespace-nowrap">
          {t(CONVERSATION_TYPE_LABELS[conversationType])}
        </span>
        <StatusPill
          label={recognition.running ? t('Recognizing · {model}', { model: recognition.label }) : recognition.starting ? t("Starting recognition…") : t("Recognition stopped")}
          state={recognition.running ? 'tracking' : recognition.starting ? 'warning' : 'offline'}
          className="text-text-2"
        />
        <span className="font-mono font-medium text-sm text-text-3">{formatElapsedTime(elapsedSeconds)}</span>
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={onExport}>
          <Download size={16} />
          {t("Export")}
        </Button>
        <Button size="sm" variant="danger" onClick={handleEnd}>
          {t("End session")}
        </Button>
      </div>
    </div>
  )
}
