import type { KeyboardEvent, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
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
  // Multi-select in History: a checkbox at the start of the card.
  selected?: boolean
  onSelectChange?: (session: ConversationSession, selected: boolean) => void
  // The whole card opens the session (Dashboard Recent sessions, which has no buttons).
  href?: string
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

export default function SessionHistoryCard({ session, onOpen, onDownload, onDelete, selected = false, onSelectChange, href }: SessionHistoryCardProps) {
  const navigate = useNavigate();
  const open = href ? () => navigate(href) : undefined;
  const hasConfidence = session.avgConfidence !== undefined;
  const lowConfidence = hasConfidence && (session.avgConfidence as number) < 90;

  return (
    <article
      {...(open ? { role: 'link', tabIndex: 0, 'aria-label': t('Open {name}', { name: session.title }), onClick: open,
        onKeyDown: (event: KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open() } } } : {})}
      className={`mb-3 flex last:mb-0 flex-col gap-4 rounded-xl2 border border-border bg-white p-4 transition-colors duration-150 hover:border-trust/40 sm:p-5 ${selected ? '!border-signal ring-1 ring-signal' : ''} ${open ? 'cursor-pointer hover:!border-signal hover:bg-signal-light/30' : ''} lg:flex-row lg:items-center lg:gap-5`}>
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-signal bg-signal-light text-signal" aria-hidden="true">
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
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm leading-relaxed text-text-2">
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
      {/* While selecting, a checkbox at the far right takes the place of the buttons
          (same column as the select-all box above the list). */}
      {onSelectChange ? (
        <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center self-end lg:self-auto">
          <input type="checkbox" checked={selected} onChange={event => onSelectChange(session, event.target.checked)}
            aria-label={t('Select {name}', { name: session.title })} className="h-5 w-5 cursor-pointer accent-signal" />
        </label>
      ) : (
      <div className="flex items-center gap-2 lg:shrink-0">
        {onOpen && <Button size="md" variant="primary" className="min-h-11 justify-center text-base" onClick={() => onOpen?.(session)}>
          <FileText size={18} aria-hidden="true" />
          <span>{t("Open")}</span>
        </Button>}
        {onDownload && <Button size="md" title={t("Export session")} aria-label={t('Export {name}', { name: session.title })} className="h-11 w-11 justify-center !border-signal/30 !bg-signal-light !p-0 !text-signal enabled:hover:!border-signal enabled:hover:!bg-signal enabled:hover:!text-white" onClick={() => onDownload?.(session)}>
          <Download size={18} aria-hidden="true" />
        </Button>}
        {onDelete && <Button size="md" title={t("Delete session")} aria-label={t('Delete {name}', { name: session.title })} variant="danger" className="h-11 w-11 justify-center !p-0 enabled:hover:!border-danger enabled:hover:!bg-danger enabled:hover:!text-white" onClick={() => onDelete?.(session)}>
          <Trash2 size={18} aria-hidden="true" />
        </Button>}
      </div>
      )}
    </article>
  );
}
