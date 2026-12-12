import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, ChevronRight, Clock3, GraduationCap, History, MessageSquare, type LucideIcon } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import QuickStartCard from '../components/dashboard/QuickStartCard'
import HeaderClock from '../components/dashboard/HeaderClock'
import { useSessionHistory } from '../hooks/useSyncedList'
import { formatDuration } from '../utils/time'
import { locale, t } from '../i18n'

// Morning 5-11, Afternoon 12-16, Evening 17-20, Night 21-4 (wraps past midnight).
function getGreeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning'
  if (hour >= 12 && hour < 17) return 'Good afternoon'
  if (hour >= 17 && hour < 21) return 'Good evening'
  return 'Good night'
}

// Where to go next, besides starting a conversation.
const helpLinks: { to: string; label: string; text: string; icon: LucideIcon }[] = [
  { to: '/learn', label: 'Learn signs', text: 'See how each sign is made, with the avatar.', icon: GraduationCap },
  { to: '/history', label: 'History', text: 'Read the transcripts of past conversations.', icon: History },
  { to: '/faq', label: 'FAQ', text: 'Short answers to common questions.', icon: BookOpen },
]

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

// Today at a glance: how many conversations, and the last one (with a way
// back to its transcript). Facts only; the statistics live on the Dashboard.
function TodayPanel() {
  const sessions = useSessionHistory()
  const { today, messagesToday, last, earlier } = useMemo(() => {
    const now = new Date()
    const sorted = [...sessions].sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
    const todays = sorted.filter(s => sameDay(new Date(s.startedAt), now))
    return { today: todays.length, messagesToday: todays.reduce((n, s) => n + s.messages.length, 0), last: sorted[0], earlier: todays.slice(1, 4) }
  }, [sessions])

  const lastWhen = last ? new Date(last.startedAt) : null
  const whenText = lastWhen
    ? sameDay(lastWhen, new Date())
      ? t('Today, {time}', { time: lastWhen.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' }) })
      : lastWhen.toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : ''

  return (
    <section aria-labelledby="home-today-title" className="tint-card flex flex-1 flex-col rounded-xl2 p-5">
      <h2 id="home-today-title" className="text-xl font-bold text-ink">{t('Today')}</h2>
      <p className="mt-2 text-base text-text-2">
        <span className="font-display text-3xl font-bold tabular-nums text-ink">{today}</span>{' '}
        {today === 1 ? t('conversation') : t('conversations')}
        {today > 0 && <> · {t('{n} messages', { n: messagesToday })}</>}
      </p>

      <div className="mt-4 border-t border-border pt-4">
        <h3 className="text-base font-semibold text-text-2">{t('Last conversation')}</h3>
        {last ? (
          <>
            <p className="mt-1 truncate text-lg font-semibold text-ink" title={last.sessionName || t('Untitled session')}>{last.sessionName || t('Untitled session')}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-base text-text-2">
              <span className="inline-flex items-center gap-1.5"><Clock3 size={16} aria-hidden="true" />{whenText} · {formatDuration(last.durationSeconds, t)}</span>
              <span className="inline-flex items-center gap-1.5"><MessageSquare size={16} aria-hidden="true" />{last.messages.length === 1 ? t('1 message') : t('{n} messages', { n: last.messages.length })}</span>
            </p>
            <Link
              to={`/summary/${encodeURIComponent(last.id)}`}
              className="mt-3 inline-flex min-h-11 items-center gap-1 font-semibold text-signal underline-offset-4 hover:text-signal-hover hover:underline"
            >
              {t('Open its summary')}
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          </>
        ) : (
          <p className="mt-1 text-base leading-relaxed text-text-2">{t('No conversations yet. Your first one will show here.')}</p>
        )}
      </div>

      {/* Earlier today: plain facts, read-only (History has the rest). Short
          windows (under 860 px tall) drop it, and the link descriptions, so Home fits one screen. */}
      {earlier.length > 0 && (
        <div className="mt-4 border-t border-border pt-4 [@media(max-height:860px)]:hidden">
          <h3 className="text-base font-semibold text-text-2">{t('Earlier today')}</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {earlier.map(s => (
              <li key={s.id} className="flex items-baseline justify-between gap-3 text-base">
                <span className="min-w-0 truncate text-ink">{s.sessionName || t('Untitled session')}</span>
                <span className="shrink-0 tabular-nums text-text-2">
                  {new Date(s.startedAt).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })} · {s.messages.length === 1 ? t('1 message') : t('{n} messages', { n: s.messages.length })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Link to="/history" className="mt-auto inline-flex min-h-11 items-center gap-1 self-start pt-3 text-base font-semibold text-signal underline-offset-4 hover:text-signal-hover hover:underline">
        {t('See all in History')}
        <ChevronRight size={18} aria-hidden="true" />
      </Link>
    </section>
  )
}

// The page the app opens on: one job, getting a conversation started.
// Fills the window so the Start card leads and nothing floats in empty space.
export default function HomePage() {
  return (
    <Page className="flex flex-col lg:min-h-[calc(100dvh-2*var(--main-pad))]">
      <PageHeader
        title={t(getGreeting(new Date().getHours()))}
        description={t("Start a conversation whenever you need it. Session setup checks your camera and microphone before you begin.")}
        actions={<HeaderClock />}
      />

      <div className="grid flex-1 gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(360px,1fr)]">
        <QuickStartCard />

        <div className="flex min-w-0 flex-col gap-4">
          <TodayPanel />

          <nav aria-labelledby="home-next-title" className="tint-card rounded-xl2 p-5">
            <h2 id="home-next-title" className="mb-3 text-xl font-bold text-ink">{t("Also here")}</h2>
            <ul className="flex flex-col gap-2.5">
              {helpLinks.map(({ to, label, text, icon: Icon }) => (
                <li key={to}>
                  <Link
                    to={to}
                    className="group flex w-full min-h-11 items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 transition-colors duration-150 ease-out hover:border-signal/50 hover:bg-signal-light motion-reduce:transition-none"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-tint text-trust" aria-hidden="true">
                      <Icon size={20} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold text-ink">{t(label)}</span>
                      <span className="block text-base leading-snug text-text-2 [@media(max-height:860px)]:hidden">{t(text)}</span>
                    </span>
                    <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-text-2 group-hover:text-signal" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </Page>
  )
}
