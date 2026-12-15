import { useState } from 'react'
import { HandMetal, Mic, MessageSquareText, RotateCcw, Copy, Check, Pencil, Keyboard } from 'lucide-react'
import { ConversationMessage } from '../../types/message'
import Badge from '../shared/Badge'
import ConfidenceBar from '../shared/ConfidenceBar'
import { useSessionStore } from '../../store/sessionStore'
import { formatElapsedTime, elapsedSecondsBetween } from '../../utils/time'
import { CONFIDENCE_BAND_TONE, CONFIDENCE_BAND_WORD, CONFIDENCE_CATEGORY_LABELS, confidenceBand } from '../../utils/confidence'
import { labelToText, otherMeanings, textToLabel } from '../../services/signCorrections'
import { DEFAULT_SIGN_LABELS } from '../../services/dataset/signLabelSearch'
import LabelPicker from '../collector/LabelPicker'
import Button from '../shared/Button'
import { phraseText, locale, t } from '../../i18n'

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
  // Receives the corrected model label (e.g. THANK_YOU) and, for a signed
  // sentence (message.glosses), which of its signs was corrected.
  onCorrect?: (message: ConversationMessage, correctedLabel: string, glossIndex?: number) => void
  // Live: the signer picks another meaning their signs allow (Correct -> Other meanings).
  onChooseMeaning?: (message: ConversationMessage, meaning: { en: string; spoken?: string }) => void
  // Reads the message aloud again. Without it the Replay button is hidden.
  onReplay?: (message: ConversationMessage) => void
  // The newest message on Live is set larger, for reading across the counter.
  emphasis?: boolean
}

export default function MessageBubble({ message, sessionStartedAt, showConfidenceBreakdown = false, onCorrect, onChooseMeaning, onReplay, emphasis = false }: MessageBubbleProps) {
  const [correcting, setCorrecting] = useState(false)
  const [correctionLabel, setCorrectionLabel] = useState('')
  // A signed sentence: which of its signs is being corrected.
  const [glossIndex, setGlossIndex] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const liveStartedAt = useSessionStore((s) => s.startedAt)
  const startedAt = sessionStartedAt !== undefined ? sessionStartedAt : liveStartedAt

  const isSign = message.source === 'sign'
  const isPhrase = message.source === 'phrase'
  // Quick phrases read in Filipino when sent in Filipino or when the app is in Filipino.
  const shownText = isPhrase ? phraseText(message.text, message.language) : message.text
  const time =
    startedAt != null
      ? formatElapsedTime(elapsedSecondsBetween(startedAt, new Date(message.timestamp).getTime()))
      : new Date(message.timestamp).toLocaleTimeString(locale(), { hour12: false })
  const hasConfidence = typeof message.confidence === 'number'
  const canCorrect = !!onCorrect && message.source === 'sign'
  const glosses = message.glosses ?? []
  const meanings = correcting && onChooseMeaning ? otherMeanings(message) : []
  // Several signs: staff first pick which one was wrong.
  const pickSign = glosses.length > 1
  function chooseGloss(index: number) {
    setGlossIndex(index)
    setCorrectionLabel(glosses[index].label)
  }
  const breakdownEntries = showConfidenceBreakdown
    ? Object.entries(message.confidenceBreakdown ?? {}).filter(
        (entry): entry is [keyof typeof CONFIDENCE_CATEGORY_LABELS, number] => typeof entry[1] === 'number',
      )
    : []

  // Each speaker's card: a full thin border and a faint tint of its colour, plus the icon and label (no bar down one side).
  const card = isSign ? 'border-border bg-signal-light/50' : isPhrase ? 'border-border bg-success-light/50' : 'border-border bg-surface-tint'
  const iconBg = isSign ? 'bg-signal-light text-signal' : isPhrase ? 'bg-success-light text-success-dark' : 'bg-muted text-trust'
  const icon = isSign ? <HandMetal size={16} /> : isPhrase ? <MessageSquareText size={16} /> : message.typed ? <Keyboard size={16} /> : <Mic size={16} />
  // Who said it first (as the Live caption does), then how: Signer · Signed, Staff · Quick phrase / Typed / Spoken.
  const who = isSign ? t('Signer') : t('Staff')
  const how = isSign ? t('Signed') : isPhrase ? t('Quick phrase') : message.typed ? t('Typed') : t('Spoken')
  const band = hasConfidence ? confidenceBand(message.confidence as number) : null
  const iconButton = 'icon-btn flex h-11 w-11 items-center justify-center rounded-lg text-text-2 transition-colors duration-150 hover:bg-muted hover:text-ink'

  return (
    <div className={`relative rounded-xl border p-3 ${card}`}>
      <div className="flex items-center gap-2 mb-1.5">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-text-2">
          <span className={`w-8 h-8 rounded-md flex items-center justify-center ${iconBg}`} aria-hidden="true">
            {icon}
          </span>
          <span className="font-bold text-ink">{who}</span>
          <span aria-hidden="true">·</span>
          <span>{how}</span>
        </span>
        <span className="font-mono font-medium text-sm text-text-2 ml-auto">{time}</span>
      </div>

      <div className={`mb-1.5 leading-relaxed text-ink [overflow-wrap:anywhere] ${emphasis ? 'text-2xl font-semibold' : 'text-lg'}`}>{shownText}</div>
      {message.correctedFrom && (
        <p className="mb-1.5 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-muted px-2 py-1 text-sm text-ink">
          <Pencil size={14} aria-hidden="true" />
          <span className="font-semibold">{t("Corrected")}</span>
          <span className="text-text-2">· {t("recognized as")} <span className="font-semibold text-ink">{message.correctedFrom}</span></span>
        </p>
      )}

      {hasConfidence && (
        <ConfidenceBar value={message.confidence as number} />
      )}

      {breakdownEntries.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-1.5">
          {breakdownEntries.map(([category, value]) => (
            <Badge key={category} className="text-xs" tone={CONFIDENCE_BAND_TONE[confidenceBand(value)]}>
              {t(CONFIDENCE_CATEGORY_LABELS[category])}: {value}{t("% confidence")}
            </Badge>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3">
        {hasConfidence ? (
          <Badge tone={CONFIDENCE_BAND_TONE[band!]}>
            {t(CONFIDENCE_BAND_WORD[band!])} · {breakdownEntries.length > 0 ? t("Overall: ") : ''}{message.confidence}{t("% confidence")}
          </Badge>
        ) : (
          <span className="text-sm text-text-2">{message.typed ? t("Typed by staff") : t("Manually selected")}</span>
        )}
        <div className="flex gap-1 ml-auto">
          {onReplay && (
            <button type="button" className={iconButton}
              title={t("Read aloud again")} aria-label={t("Read this message aloud again")} onClick={() => onReplay(message)}>
              <RotateCcw size={16} />
            </button>
          )}
          <button type="button" className={iconButton}
            title={copied ? t("Copied") : t("Copy")} aria-label={copied ? t("Copied") : t("Copy message")}
            onClick={() => {
              void navigator.clipboard?.writeText(shownText).then(() => {
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }).catch(() => {})
            }}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
          </button>
          {canCorrect && (
            <button type="button" className="flex min-h-10 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-sky"
              title={t("Correct this sign")} aria-label={t("Correct this sign")} aria-expanded={correcting}
              onClick={() => {
                if (glosses.length === 1) chooseGloss(0)
                else if (pickSign) { setGlossIndex(null); setCorrectionLabel('') }
                else setCorrectionLabel(textToLabel(message.text))
                setCorrecting(open => !open)
              }}>
              <Pencil size={16} aria-hidden="true" />{t("Correct")}
            </button>
          )}
        </div>
      </div>
      {canCorrect && correcting && (
        <form className="mt-2 flex flex-wrap items-end gap-2 rounded-lg bg-sky p-3"
          onSubmit={event => {
            event.preventDefault()
            if (!correctionLabel || (glosses.length > 0 && glossIndex === null)) return
            onCorrect?.(message, correctionLabel, glosses.length > 0 ? glossIndex ?? undefined : undefined)
            setCorrecting(false)
          }}>
          {/* The signs were right but the sentence means something else: the other readings the signs allow. */}
          {meanings.length > 0 && (
            <fieldset className="w-full">
              <legend className="mb-1.5 text-base font-semibold text-ink">{t("Other meanings")}</legend>
              <div className="flex flex-wrap gap-1.5">
                {meanings.map(meaning => (
                  <Button key={meaning.en} type="button" className="min-h-11"
                    onClick={() => { onChooseMeaning?.(message, meaning); setCorrecting(false) }}>
                    {meaning.en}
                  </Button>
                ))}
              </div>
            </fieldset>
          )}
          {/* A sentence of several signs: pick the wrong one first; the sentence is rebuilt after saving. */}
          {pickSign && (
            <fieldset className="w-full">
              <legend className="mb-1.5 text-base font-semibold text-ink">{t("Which sign was wrong?")}</legend>
              <div className="flex flex-wrap gap-1.5">
                {glosses.map((gloss, index) => (
                  <Button key={gloss.requestId ?? index} type="button" aria-pressed={glossIndex === index}
                    variant={glossIndex === index ? 'primary-ghost' : 'default'} className="min-h-11"
                    title={gloss.correctedFrom ? t("Corrected · recognized as {sign}", { sign: labelToText(gloss.correctedFrom) })
                      : gloss.decodedBy === 'dropped' ? t("Left out of the sentence. Choose it to put it back.") : undefined}
                    onClick={() => chooseGloss(index)}>
                    {gloss.correctedFrom && <Pencil size={14} aria-hidden="true" />}
                    <span className={gloss.decodedBy === 'dropped' ? 'line-through decoration-2' : undefined}>{labelToText(gloss.label)}</span>
                    {gloss.correctedFrom && <span className="sr-only">{t("(corrected)")}</span>}
                    {gloss.decodedBy === 'dropped' && <span className="sr-only">{t("(left out)")}</span>}
                  </Button>
                ))}
              </div>
            </fieldset>
          )}
          {(!pickSign || glossIndex !== null) && (
            <div className="min-w-[220px] flex-1">
              <LabelPicker knownLabels={DEFAULT_SIGN_LABELS} selectedLabel={correctionLabel}
                onSelectLabel={setCorrectionLabel} labelText={t("What was actually signed?")} />
            </div>
          )}
          <Button type="submit" size="sm" variant="primary" disabled={!correctionLabel || (glosses.length > 0 && glossIndex === null)}>{t("Save correction")}</Button>
          <Button type="button" size="sm" onClick={() => setCorrecting(false)}>{t("Cancel")}</Button>
        </form>
      )}
    </div>
  )
}
