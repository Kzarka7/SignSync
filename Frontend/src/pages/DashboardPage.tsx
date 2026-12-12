import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Minus } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import RecentSessions from '../components/dashboard/RecentSessions'
import { BarRows, ColumnChart, EmptyNote, StackedBar, StatPanel, type ColumnDatum } from '../components/dashboard/StatsCharts'
import { useSessionHistory } from '../hooks/useSyncedList'
import { computeUsageStats, type SignTrend, type StatsRange } from '../services/usageStats'
import { CONFIDENCE_BAND_WORD, confidenceBand } from '../utils/confidence'
import { formatDuration } from '../utils/time'
import { tokenColor } from '../styles/tokens'
import { locale, t } from '../i18n'

const RANGES: { value: StatsRange; label: string }[] = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'all', label: 'All time' },
]

const BAND_BAR = { sure: 'bg-success', unsure: 'bg-amber', low: 'bg-danger' } as const

function hourLabel(hour: number) {
  return new Date(2000, 0, 1, hour).toLocaleTimeString(locale(), { hour: 'numeric' })
}

// Sign uses against the period just before (7 and 30 days only).
function Trend({ sign, range }: { sign: SignTrend; range: StatsRange }) {
  if (range === 'all') return null
  const diff = sign.uses - sign.previousUses
  const Icon = diff > 0 ? ArrowUp : diff < 0 ? ArrowDown : Minus
  const words = sign.previousUses === 0
    ? t('New')
    : diff === 0 ? t('Same as before') : diff > 0 ? t('Up {n}', { n: diff }) : t('Down {n}', { n: -diff })
  return (
    <span className="inline-flex w-[8.5rem] items-center gap-1 text-sm text-text-2" title={t('{n} in the period before', { n: sign.previousUses })}>
      <Icon size={16} aria-hidden="true" />
      {words}
    </span>
  )
}

// Statistics about how SignSync has been used, from the sessions saved on
// this PC. A Developer mode page (Settings → Developer mode).
export default function DashboardPage() {
  const sessions = useSessionHistory()
  const [range, setRange] = useState<StatsRange>('30d')
  const stats = useMemo(() => computeUsageStats(sessions, range), [sessions, range])
  const empty = stats.sessionCount === 0

  const overTime: ColumnDatum[] = stats.overTime.buckets.map(b => {
    const date = new Date(b.start)
    const long = date.toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric' })
    return {
      key: b.key,
      label: stats.overTime.unit === 'week' ? t('Week of {date}', { date: date.toLocaleDateString(locale(), { month: 'short', day: 'numeric' }) }) : long,
      short: range === '7d' ? date.toLocaleDateString(locale(), { weekday: 'short' }) : date.toLocaleDateString(locale(), { month: 'numeric', day: 'numeric' }),
      value: b.sessions,
      detail: t('{n} messages', { n: b.messages }),
    }
  })

  // Hours of the school day by default; wider when messages fall outside it.
  const used = stats.byHour.map((n, h) => (n > 0 ? h : -1)).filter(h => h >= 0)
  const fromHour = Math.min(7, ...used)
  const toHour = Math.max(18, ...used)
  const byHour: ColumnDatum[] = stats.byHour.slice(fromHour, toHour + 1).map((value, i) => {
    const hour = fromHour + i
    return { key: String(hour), label: `${hourLabel(hour)}–${hourLabel((hour + 1) % 24)}`, short: hourLabel(hour), value }
  })

  const staff = stats.sources.phrase + stats.sources.spoken + stats.sources.typed
  const scoredTotal = stats.bands.sure + stats.bands.unsure + stats.bands.low
  const numbers = [
    { label: t('Sessions'), value: String(stats.sessionCount), note: t('Conversations saved') },
    { label: t('Messages'), value: String(stats.messageCount), note: t('{signed} signed · {staff} from staff', { signed: stats.sources.signed, staff }) },
    { label: t('Average length'), value: stats.averageDurationSeconds === null ? '—' : formatDuration(stats.averageDurationSeconds, t), note: t('Per session') },
    {
      label: t('Average sign confidence'),
      value: stats.averageConfidence === null ? '—' : `${stats.averageConfidence}%`,
      note: stats.averageConfidence === null
        ? t('No recognized signs yet')
        : t('{band} · from {n} signs', { band: t(CONFIDENCE_BAND_WORD[confidenceBand(stats.averageConfidence)]), n: stats.scoredMessageCount }),
    },
  ]

  return (
    <Page>
      <PageHeader
        title={t('Dashboard')}
        description={t('How SignSync has been used, from the sessions saved on this PC.')}
        actions={
          <div role="radiogroup" aria-label={t('Date range')} className="flex rounded-xl border border-border bg-sky p-1">
            {RANGES.map(r => (
              <button
                key={r.value}
                type="button"
                role="radio"
                aria-checked={range === r.value}
                onClick={() => setRange(r.value)}
                className={`min-h-11 rounded-lg px-3.5 text-base font-semibold transition-colors duration-150 ease-out motion-reduce:transition-none ${
                  range === r.value ? 'border border-border bg-surface text-signal-ink shadow-sm' : 'text-text-2 hover:text-ink'
                }`}
              >
                {t(r.label)}
              </button>
            ))}
          </div>
        }
      />

      <section aria-label={t('Totals')} className="mb-4 grid overflow-hidden rounded-xl2 border border-border bg-surface sm:grid-cols-2 xl:grid-cols-4">
        {numbers.map((n, i) => (
          <div key={n.label} className={`px-5 py-4 ${i > 0 ? 'border-t border-border sm:border-t-0' : ''} ${i % 2 === 1 ? 'sm:border-l' : ''} ${i >= 2 ? 'sm:border-t xl:border-t-0' : ''} ${i === 2 ? 'xl:border-l' : ''} border-border`}>
            <p className="text-base font-semibold text-text-2">{n.label}</p>
            <p className="mt-1 font-display text-3xl font-bold tabular-nums tracking-tight text-ink">{n.value}</p>
            <p className="mt-1 text-base text-text-2">{n.note}</p>
          </div>
        ))}
      </section>

      <div className="mb-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(340px,1fr)]">
        <StatPanel
          titleId="stats-over-time"
          title={t('Sessions over time')}
          description={stats.overTime.unit === 'week' ? t('Sessions per week.') : t('Sessions per day.')}
        >
          {empty ? <EmptyNote>{t('No sessions in this period.')}</EmptyNote> : (
            <ColumnChart data={overTime} caption={t('Sessions over time')} valueLabel={t('sessions')} every={overTime.length > 16 ? Math.ceil(overTime.length / 10) : 1} />
          )}
        </StatPanel>
        <StatPanel titleId="stats-who" title={t('Who said what')} description={t('Every message, by how it was sent.')}>
          {stats.messageCount === 0 ? <EmptyNote>{t('No messages in this period.')}</EmptyNote> : (
            <StackedBar
              caption={t('Who said what')}
              segments={[
                { key: 'signed', label: t('Signed'), value: stats.sources.signed, color: tokenColor('message-sign') },
                { key: 'phrase', label: t('Quick phrase'), value: stats.sources.phrase, color: tokenColor('message-phrase') },
                {
                  key: 'speech', label: t('Spoken or typed'), value: stats.sources.spoken + stats.sources.typed, color: tokenColor('message-speech'),
                  detail: t('{spoken} spoken · {typed} typed', { spoken: stats.sources.spoken, typed: stats.sources.typed }),
                },
              ]}
            />
          )}
        </StatPanel>
      </div>

      <div className="mb-4 grid items-start gap-4 xl:grid-cols-2">
        <StatPanel titleId="stats-recognition" title={t('Recognition')} description={t('How sure the model was about each signed message.')}>
          {scoredTotal === 0 ? <EmptyNote>{t('No recognized signs in this period.')}</EmptyNote> : (
            <BarRows
              max={scoredTotal}
              data={(['sure', 'unsure', 'low'] as const).map(band => ({
                key: band,
                label: t(CONFIDENCE_BAND_WORD[band]),
                value: stats.bands[band],
                text: `${stats.bands[band]} · ${Math.round((stats.bands[band] / scoredTotal) * 100)}%`,
                barClass: BAND_BAR[band],
              }))}
            />
          )}
          {stats.corrections > 0 && (
            <p className="mt-4 text-base text-text-2">{t('{n} signs were corrected by hand.', { n: stats.corrections })}</p>
          )}
        </StatPanel>
        <StatPanel titleId="stats-hours" title={t('Busiest hours')} description={t('Messages by hour of the day.')}>
          {stats.messageCount === 0 ? <EmptyNote>{t('No messages in this period.')}</EmptyNote> : (
            <ColumnChart data={byHour} caption={t('Busiest hours')} valueLabel={t('messages')} every={byHour.length > 12 ? 2 : 1} height={140} />
          )}
        </StatPanel>
      </div>

      <div className="mb-4 grid items-start gap-4 xl:grid-cols-2">
        <StatPanel
          titleId="stats-signs"
          title={t('Most recognized signs')}
          description={range === 'all' ? t('Times each sign was recognized, with its average confidence.') : t('Times each sign was recognized, compared with the period before.')}
        >
          {stats.topSigns.length === 0 ? <EmptyNote>{t('No recognized signs in this period.')}</EmptyNote> : (
            <BarRows
              data={stats.topSigns.map(sign => ({
                key: sign.sign,
                label: sign.sign,
                title: sign.sign,
                value: sign.uses,
                text: sign.averageConfidence === null ? `${sign.uses}×` : `${sign.uses}× · ${sign.averageConfidence}%`,
                aside: <Trend sign={sign} range={range} />,
              }))}
            />
          )}
        </StatPanel>
        <StatPanel titleId="stats-phrases" title={t('Quick phrases used')} description={t('The phrases staff picked most often.')}>
          {stats.topPhrases.length === 0 ? <EmptyNote>{t('No quick phrases used in this period.')}</EmptyNote> : (
            <BarRows wideLabels data={stats.topPhrases.map(p => ({ key: p.text, label: t(p.text), title: t(p.text), value: p.uses, text: `${p.uses}×` }))} />
          )}
        </StatPanel>
      </div>

      <RecentSessions />
    </Page>
  )
}
