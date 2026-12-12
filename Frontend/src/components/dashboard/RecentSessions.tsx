import { useMemo } from 'react'
import { useSessionHistory } from '../../hooks/useSyncedList'
import { ConversationSession, SavedSession } from '../../types/session'
import { CONVERSATION_TYPE_LABELS } from '../../types/conversation'
import { Link, useNavigate } from 'react-router-dom'
import SessionHistoryCard from '../history/SessionHistoryCard'
import Card from '../shared/Card'
import { t } from '../../i18n'

const RECENT_SESSIONS_LIMIT = 3

function toConversationSession(saved: SavedSession): ConversationSession {
  return {
    id: saved.id,
    title: saved.sessionName,
    location: t(CONVERSATION_TYPE_LABELS[saved.conversationType] ?? 'Other'),
    type: saved.conversationType ?? 'other',
    startedAt: saved.startedAt,
    durationMinutes: Math.max(0, Math.round(saved.durationSeconds / 60)),
    messageCount: saved.messages.length,
    avgConfidence: saved.avgConfidence ?? undefined,
  }
}

export default function RecentSessions() {
  // Read once on mount - this component remounts whenever the dashboard is
  // navigated to, so it always reflects the latest session saved from a
  // live conversation. Real recorded sessions only - no seeded demo data.
  const storedSessions = useSessionHistory()
  const navigate = useNavigate()

  const sessions = useMemo(() => {
    return storedSessions
      .map(toConversationSession)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
      .slice(0, RECENT_SESSIONS_LIMIT)
  }, [storedSessions])

  return (
    <Card className="tint-card p-4 sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-bold text-ink">{t("Recent sessions")}</h2>
        {sessions.length > 0 && <Link to="/history" className="text-base font-semibold text-signal hover:text-signal-hover">{t("See all in History")}</Link>}
      </div>
      {sessions.length === 0 && (
        <div className="rounded-lg bg-sky px-4 py-5 text-base leading-relaxed text-text-2">{t("No sessions yet. Start a live conversation to see it here.")}</div>
      )}
      {/* The same card as History (Open only here; export and delete live in History). */}
      {sessions.map((s) => (
        <SessionHistoryCard key={s.id} session={s} onOpen={session => navigate(`/summary/${session.id}`)} />
      ))}
    </Card>
  )
}
