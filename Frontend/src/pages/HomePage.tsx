import { Link } from 'react-router-dom'
import { BookOpen, ChevronRight, GraduationCap, History, type LucideIcon } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import QuickStartCard from '../components/dashboard/QuickStartCard'
import FirstRunGuide from '../components/dashboard/FirstRunGuide'
import HeaderClock from '../components/dashboard/HeaderClock'
import { useSessionHistory } from '../hooks/useSyncedList'
import { t } from '../i18n'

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

// The page the app opens on: one job, getting a conversation started.
// Numbers about past conversations live on the Dashboard (Developer mode).
export default function HomePage() {
  const firstRun = useSessionHistory().length === 0
  return (
    <Page>
      <PageHeader
        title={t(getGreeting(new Date().getHours()))}
        description={t("Start a conversation whenever you need it. Session setup checks your camera and microphone before you begin.")}
        actions={<HeaderClock />}
      />

      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(390px,1fr)]">
        <QuickStartCard />
        {firstRun ? (
          <FirstRunGuide />
        ) : (
          <nav aria-labelledby="home-next-title" className="tint-card flex flex-col rounded-xl2 p-4 sm:p-5">
            <h2 id="home-next-title" className="mb-3 text-xl font-bold text-ink">{t("Also here")}</h2>
            <ul className="flex flex-1 flex-col gap-2">
              {helpLinks.map(({ to, label, text, icon: Icon }) => (
                <li key={to} className="flex-1">
                  <Link
                    to={to}
                    className="group flex h-full min-h-11 items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 transition-colors duration-150 ease-out hover:border-signal/50 hover:bg-signal-light motion-reduce:transition-none"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-tint text-trust" aria-hidden="true">
                      <Icon size={20} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold text-ink">{t(label)}</span>
                      <span className="block text-base leading-snug text-text-2">{t(text)}</span>
                    </span>
                    <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-text-2 group-hover:text-signal" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </Page>
  )
}
