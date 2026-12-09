import { HandMetal, Mic, MessageSquareText } from "lucide-react";
import { tokenColor } from "../../styles/tokens";
import { ConversationMessage } from "../../types/message";
import Card from "../shared/Card";
import ConfidenceBar from '../shared/ConfidenceBar'
import Badge from '../shared/Badge'
import { CONFIDENCE_CATEGORY_LABELS } from '../../utils/confidence'
import { useSessionStore } from '../../store/sessionStore'
import { formatElapsedTime, elapsedSecondsBetween } from '../../utils/time'
import { locale, t } from '../../i18n'

interface SpeechSubtitleProps {
  // null/undefined - nothing signed or spoken yet this session, so there's
  // no source to badge and no timestamp to show.
  message: ConversationMessage | null | undefined
  sessionStartedAt?: number | null
}

export default function SpeechSubtitle({ message, sessionStartedAt } : SpeechSubtitleProps ) {
  const liveStartedAt = useSessionStore((s) => s.startedAt)
  const startedAt = sessionStartedAt !== undefined ? sessionStartedAt : liveStartedAt

  const hasMessage = message != null

  const isSign = message?.source === "sign";
  const isPhrase = message?.source === "phrase";
  const time =
    hasMessage
      ? (startedAt != null
          ? formatElapsedTime(elapsedSecondsBetween(startedAt, new Date(message.timestamp).getTime()))
          : new Date(message.timestamp).toLocaleTimeString(locale(), { hour12: false }))
      : null
  const icon = isSign ? <HandMetal size={16} /> : isPhrase ? <MessageSquareText size={16} /> : <Mic size={16} />;
  const label = isSign ? t("Signed") : isPhrase ? t("Phrase") : t("Spoken");
  const iconBg = isSign ? "bg-signal-light text-signal" : isPhrase ? "bg-success-light text-success-dark" : "bg-muted text-trust";
  const borderColor = tokenColor(isSign ? 'message-sign' : isPhrase ? 'message-phrase' : 'message-speech');

  return (
    <Card className="relative overflow-hidden pl-7 w-full min-w-0">
      <div className="flex justify-between items-center">
        <span className="text-base text-text-2 font-bold uppercase tracking-wide">
          {t("Transcription")}
        </span>
        {time && (
          <span className="font-mono font-medium text-sm text-text-2 ml-auto">
            {time}
          </span>
        )}
      </div>
      {hasMessage && (
        <div className="flex items-center gap-2 my-1.5">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-text-2">
            <span
              className={`w-8 h-8 rounded-md flex items-center justify-center ${iconBg}`}
            >
              {icon}
            </span>
            {label}
          </span>
        </div>
      )}
      <div
        className="absolute left-0 top-0 bottom-0 w-[4px] "
        style={{ borderLeft: `3px solid ${hasMessage ? borderColor : tokenColor('border')}` }}
      />

      {/* Content wrapper with auto-wrap rules */}
      <div className={`text-2xl leading-relaxed break-words whitespace-normal ${hasMessage ? 'text-ink font-bold' : 'text-text-2 font-medium mt-1.5'}`}>
        {hasMessage ? message.text : t("Waiting for signed or spoken input...")}
      </div>
      {hasMessage && typeof message.confidence==='number' && <div className="mt-2 space-y-1.5">
        <ConfidenceBar bar={message} rate={message.confidence>=90 ? 'ok' : 'med'} />
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(message.confidenceBreakdown ?? {}).filter(([,value])=>typeof value==='number').map(([category,value])=>(
            <Badge key={category} className="text-xs" tone={value!>=90 ? 'ok' : 'med'}>
              {CONFIDENCE_CATEGORY_LABELS[category as keyof typeof CONFIDENCE_CATEGORY_LABELS]}: {value}{t("% confidence")}
            </Badge>
          ))}
        </div>
        <Badge className="text-sm" tone={message.confidence>=90 ? 'ok' : 'med'}>{t("Overall:")}{" "}{message.confidence}{t("% confidence")}</Badge>
      </div>}
    </Card>
  );
}

