import { Video, FileText, Download, Trash2, Printer } from "lucide-react";
import { ConversationSession } from "../../types/session";
import Button from "../shared/Button";
import Badge from '../shared/Badge';
import { locale, t } from '../../i18n'

interface SessionHistoryCardProps {
  session: ConversationSession
  onOpen?: (session: ConversationSession) => void
  onDownload?: (session: ConversationSession) => void
  onPrint?: (session: ConversationSession) => void
  onDelete?: (session: ConversationSession) => void
}

function startedLabel(iso: string) {
  const date = new Date(iso)
  // The year only when it is not this year, so older sessions are not mistaken for recent ones.
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleString(locale(), {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  })
}

export default function SessionHistoryCard({ session, onOpen, onDownload, onDelete, onPrint }: SessionHistoryCardProps) {
  const hasConfidence = session.avgConfidence !== undefined;
  const lowConfidence = hasConfidence && (session.avgConfidence as number) < 90;

  return (
    <article className="mb-3 flex flex-col gap-4 rounded-xl2 border border-border bg-white p-4 sm:p-5 lg:flex-row lg:items-center lg:gap-5">
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky text-text-2">
          <Video size={22} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          {/* Names identify a session, so they wrap (two lines at most) instead of being cut. */}
          <h2 className="line-clamp-2 text-lg font-bold text-ink [overflow-wrap:anywhere]" title={session.title}>{session.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm leading-relaxed text-text-2">
            {session.type && <span className="font-semibold text-ink">{session.location}</span>}
            <span>{startedLabel(session.startedAt)}</span>
            <span className="tabular-nums">{session.durationMinutes < 1 ? t('Under 1 min') : t('{n} min', { n: session.durationMinutes })}</span>
            <span className="tabular-nums">{session.messageCount === 1 ? t('1 message') : t('{n} messages', { n: session.messageCount })}</span>
            {hasConfidence ? (
              <Badge tone={lowConfidence ? 'med' : 'ok'}>{t('{n}% confidence', { n: session.avgConfidence ?? 0 })}</Badge>
            ) : (
              <span className="font-medium text-text-2">{t("No confidence data")}</span>
            )}
          </div>
        </div>
      </div>
      {/* One primary action (open the summary); the rest are secondary; delete last, away from it. */}
      <div className="flex flex-wrap gap-2 lg:shrink-0">
        <Button size="md" variant="primary" className="min-h-11 justify-center text-base" onClick={() => onOpen?.(session)}>
          <FileText size={18} aria-hidden="true" />
          <span>{t("Open")}</span>
        </Button>
        <Button size="md" aria-label={t('Print {name}', { name: session.title })} className="min-h-11 justify-center text-base" onClick={() => onPrint?.(session)}>
          <Printer size={18} aria-hidden="true" />
          <span>{t("Print")}</span>
        </Button>
        <Button size="md" title={t("Export session")} aria-label={t('Export {name}', { name: session.title })} className="min-h-11 min-w-11 justify-center" onClick={() => onDownload?.(session)}>
          <Download size={18} aria-hidden="true" />
        </Button>
        <Button size="md" title={t("Delete session")} aria-label={t('Delete {name}', { name: session.title })} variant="danger" className="min-h-11 min-w-11 justify-center" onClick={() => onDelete?.(session)}>
          <Trash2 size={18} aria-hidden="true" />
        </Button>
      </div>
    </article>
  );
}
