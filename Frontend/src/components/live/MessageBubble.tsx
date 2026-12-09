import { useState } from 'react'
import { tokenColor } from '../../styles/tokens'
import { HandMetal, Mic, MessageSquareText, RotateCcw, Copy, Check, Pencil } from 'lucide-react'
import { ConversationMessage } from '../../types/message'
import Badge from '../shared/Badge'
import ConfidenceBar from '../shared/ConfidenceBar'
import { useSessionStore } from '../../store/sessionStore'
import { formatElapsedTime, elapsedSecondsBetween } from '../../utils/time'
import { CONFIDENCE_CATEGORY_LABELS } from '../../utils/confidence'
import { textToLabel } from '../../services/signCorrections'
import { DEFAULT_SIGN_LABELS } from '../../services/dataset/signLabelSearch'
import LabelPicker from '../collector/LabelPicker'
import Button from '../shared/Button'
import { locale, t } from '../../i18n'

interface MessageBubbleProps {
  message: ConversationMessage
  // Epoch ms the message's session started at. Defaults to the live
  // session's own startedAt (from sessionStore) - the same clock/time
  // source LiveTopbar's counter reads - so Live Conversation needs no
  // separate timer. History's Replay/Session Summary view passes the
  // *saved* session's own startedAt instead, since the live store no
  // longer reflects a past session.
  sessionStartedAt?: number | null
  // Only the History Replay/Session Summary transcript sets this - Live
  // Conversation and the History list both keep showing just the overall
  // confidence.
  showConfidenceBreakdown?: boolean
  // Live Conversation only: lets the user replace a wrongly recognized sign.
  // Receives the corrected model label (e.g. THANK_YOU).
  onCorrect?: (message: ConversationMessage, correctedLabel: string) => void
  // Reads the message aloud again. Without it the Replay button is hidden.
  onReplay?: (message: ConversationMessage) => void
}

export default function MessageBubble({ message, sessionStartedAt, showConfidenceBreakdown = false, onCorrect, onReplay }: MessageBubbleProps) {
  const [correcting, setCorrecting] = useState(false)
  const [correctionLabel, setCorrectionLabel] = useState('')
  const [copied, setCopied] = useState(false)
  const liveStartedAt = useSessionStore((s) => s.startedAt)
  const startedAt = sessionStartedAt !== undefined ? sessionStartedAt : liveStartedAt

  const isSign = message.source === 'sign'
  const isPhrase = message.source === 'phrase'
  const time =
    startedAt != null
      ? formatElapsedTime(elapsedSecondsBetween(startedAt, new Date(message.timestamp).getTime()))
      : new Date(message.timestamp).toLocaleTimeString(locale(), { hour12: false })
  const hasConfidence = typeof message.confidence === 'number'
  const canCorrect = !!onCorrect && message.source === 'sign'
  const breakdownEntries = showConfidenceBreakdown
    ? Object.entries(message.confidenceBreakdown ?? {}).filter(
        (entry): entry is [keyof typeof CONFIDENCE_CATEGORY_LABELS, number] => typeof entry[1] === 'number',
      )
    : []

  const accentColor = tokenColor(isSign ? 'message-sign' : isPhrase ? 'message-phrase' : 'message-speech')
  const iconBg = isSign ? 'bg-signal-light text-signal' : isPhrase ? 'bg-success-light text-success-dark' : 'bg-muted text-trust'
  const icon = isSign ? <HandMetal size={16} /> : isPhrase ? <MessageSquareText size={16} /> : <Mic size={16} />
  const label = isSign ? t('Signed') : isPhrase ? t('Phrase') : t('Spoken')

  return (
    <div
      className="pl-4 relative"
      style={{ borderLeft: `3px solid ${accentColor}` }}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-text-2">
          <span className={`w-8 h-8 rounded-md flex items-center justify-center ${iconBg}`}>
            {icon}
          </span>
          {label}
        </span>
        <span className="font-mono font-medium text-sm text-text-2 ml-auto">{time}</span>
      </div>

      <div className="mb-1.5 text-lg leading-relaxed text-ink [overflow-wrap:anywhere]">{message.text}</div>
      {message.correctedFrom && (
        <p className="mb-1.5 text-base text-text-2">{t("Corrected · recognized as")}{" "}<span className="font-semibold">{message.correctedFrom}</span></p>
      )}

      {hasConfidence && (
        <ConfidenceBar 
          bar={message}
          rate={(message.confidence ?? 0) >= 90 ? 'ok' : 'med'}
        />
      )}

      {breakdownEntries.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-1.5">
          {breakdownEntries.map(([category, value]) => (
            <Badge key={category} className="text-xs" tone={value >= 90 ? 'ok' : 'med'}>
              {CONFIDENCE_CATEGORY_LABELS[category]}: {value}{t("% confidence")}
            </Badge>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3">
        {hasConfidence ? (
          <Badge className="text-sm" tone={(message.confidence as number) >= 90 ? 'ok' : 'med'}>
            {breakdownEntries.length > 0 ? t("Overall: ") : ''}{message.confidence}{t("% confidence")}
          </Badge>
        ) : (
          <span className="text-sm text-text-2">{t("Manually selected")}</span>
        )}
        <div className="flex gap-1 ml-auto">
          {onReplay && (
            <button type="button" className="w-8 h-8 rounded-md flex items-center justify-center text-text-2 hover:bg-muted hover:text-ink"
              title={t("Read aloud again")} aria-label={t("Read this message aloud again")} onClick={() => onReplay(message)}>
              <RotateCcw size={16} />
            </button>
          )}
          <button type="button" className="w-8 h-8 rounded-md flex items-center justify-center text-text-2 hover:bg-muted hover:text-ink"
            title={copied ? t("Copied") : t("Copy")} aria-label={copied ? t("Copied") : t("Copy message")}
            onClick={() => {
              void navigator.clipboard?.writeText(message.text).then(() => {
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }).catch(() => {})
            }}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
          </button>
          {canCorrect && (
            <button type="button" className="w-8 h-8 rounded-md flex items-center justify-center text-text-2 hover:bg-muted hover:text-ink"
              title={t("Correct this sign")} aria-label={t("Correct this sign")} aria-expanded={correcting}
              onClick={() => {
                setCorrectionLabel(textToLabel(message.text))
                setCorrecting(open => !open)
              }}>
              <Pencil size={16} />
            </button>
          )}
        </div>
      </div>
      {canCorrect && correcting && (
        <form className="mt-2 flex flex-wrap items-end gap-2 rounded-lg bg-sky p-3"
          onSubmit={event => {
            event.preventDefault()
            if (!correctionLabel) return
            onCorrect?.(message, correctionLabel)
            setCorrecting(false)
          }}>
          <div className="min-w-[220px] flex-1">
            <LabelPicker knownLabels={DEFAULT_SIGN_LABELS} selectedLabel={correctionLabel}
              onSelectLabel={setCorrectionLabel} labelText={t("What was actually signed?")} />
          </div>
          <Button type="submit" size="sm" variant="primary" disabled={!correctionLabel}>{t("Save correction")}</Button>
          <Button type="button" size="sm" onClick={() => setCorrecting(false)}>{t("Cancel")}</Button>
        </form>
      )}
    </div>
  )
}
