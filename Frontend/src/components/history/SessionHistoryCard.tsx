import type { ReactNode } from "react";
import { CalendarDays, Clock3, Download, FileText, MessageSquareText, Trash2, Video } from "lucide-react";
import { ConversationSession } from "../../types/session";
import Button from "../shared/Button";
import Badge from '../shared/Badge';
import { locale, t } from '../../i18n'

interface SessionHistoryCardProps {
  session: ConversationSession
  onOpen?: (session: ConversationSession) => void
  onDownload?: (session: ConversationSession) => void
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

// One small fact with its icon, so the row reads at a glance.
function Meta({ icon: Icon, children }: { icon: typeof Clock3; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <Icon size={15} aria-hidden="true" className="shrink-0 text-trust" />
      {children}
    </span>
  )
}

export default function SessionHistoryCard({ session, onOpen, onDownload, onDelete }: SessionHistoryCardProps) {
  const hasConfidence = session.avgConfidence !== undefined;
  const lowConfidence = hasConfidence && (session.avgConfidence as number) < 90;

  return (
    <article className="mb-3 flex flex-col gap-4 rounded-xl2 border border-border bg-white p-4 transition-colors duration-150 hover:border-trust/40 sm:p-5 lg:flex-row lg:items-center lg:gap-5">
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-trust to-trust-deep text-white shadow-sm" aria-hidden="true">
          <Video size={22} />
        </div>
        <div className="min-w-0 flex-1">
          {/* Names identify a session, so they wrap (two lines at most) instead of being cut. */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="line-clamp-2 min-w-0 text-lg font-bold text-ink [overflow-wrap:anywhere]" title={session.title}>{session.title}</h2>
            {session.type && (
              <span className="shrink-0 rounded-md border border-trust/20 bg-trust/10 px-2 py-0.5 text-sm font-semibold text-trust">{session.location}</span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm leading-relaxed text-text-2">
            <Meta icon={CalendarDays}>{startedLabel(session.startedAt)}</Meta>
            <Meta icon={Clock3}>{session.durationMinutes < 1 ? t('Under 1 min') : t('{n} min', { n: session.durationMinutes })}</Meta>
            <Meta icon={MessageSquareText}>{session.messageCount === 1 ? t('1 message') : t('{n} messages', { n: session.messageCount })}</Meta>
            {hasConfidence ? (
              <Badge tone={lowConfidence ? 'med' : 'ok'}>{t('{n}% confidence', { n: session.avgConfidence ?? 0 })}</Badge>
            ) : (
              <Badge tone="neutral">{t("No confidence data")}</Badge>
            )}
          </div>
        </div>
      </div>
      {/* One primary action (open the summary); export and delete are 44 x 44 icons, delete last. */}
      <div className="flex items-center gap-2 lg:shrink-0">
        <Button size="md" variant="primary" className="min-h-11 justify-center !border-trust !bg-trust text-base enabled:hover:!border-trust-deep enabled:hover:!bg-trust-deep" onClick={() => onOpen?.(session)}>
          <FileText size={18} aria-hidden="true" />
          <span>{t("Open")}</span>
        </Button>
        <Button size="md" title={t("Export session")} aria-label={t('Export {name}', { name: session.title })} className="h-11 w-11 justify-center !border-signal/30 !bg-signal-light !p-0 !text-signal enabled:hover:!bg-signal-light-hover" onClick={() => onDownload?.(session)}>
          <Download size={18} aria-hidden="true" />
        </Button>
        <Button size="md" title={t("Delete session")} aria-label={t('Delete {name}', { name: session.title })} variant="danger" className="h-11 w-11 justify-center !p-0 enabled:hover:!border-danger enabled:hover:!bg-danger enabled:hover:!text-white" onClick={() => onDelete?.(session)}>
          <Trash2 size={18} aria-hidden="true" />
        </Button>
      </div>
    </article>
  );
}
