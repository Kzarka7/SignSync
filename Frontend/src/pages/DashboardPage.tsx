import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import QuickStartCard from '../components/dashboard/QuickStartCard'
import MetricGrid from '../components/dashboard/MetricGrid'
import RecentSessions from '../components/dashboard/RecentSessions'
import FrequentPhrases from '../components/dashboard/FrequentPhrases'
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

export default function DashboardPage() {
  // No saved sessions yet: explain the flow instead of showing zeros.
  const firstRun = useSessionHistory().length === 0
  return (
    <Page>
      <PageHeader
        title={t(getGreeting(new Date().getHours()))}
        description={t("Start a conversation whenever you need it. Session setup checks your camera and microphone before you begin.")}
        actions={<HeaderClock />}
      />

      <div className="mb-4 grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(390px,1fr)] xl:gap-4">
        <QuickStartCard />
        {firstRun ? <FirstRunGuide /> : <MetricGrid />}
      </div>

      {firstRun ? (
        <FrequentPhrases />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,1fr)] xl:gap-4">
          <RecentSessions />
          <FrequentPhrases />
        </div>
      )}
    </Page>
  )
}