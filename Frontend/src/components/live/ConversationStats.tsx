import { useEffect, useState } from 'react'
import { AlertTriangle, Hand, MessageSquare } from 'lucide-react'
import type { ConversationMessage } from '../../types/message'
import { CONFIDENCE_BAND_WORD, confidenceBand, type ConfidenceBand } from '../../utils/confidence'
import { formatElapsedTime } from '../../utils/time'
import { t } from '../../i18n'

const BAND_DOT: Record<ConfidenceBand, string> = { sure: 'bg-success', unsure: 'bg-amber', low: 'bg-danger' }
const BAND_TEXT: Record<ConfidenceBand, string> = { sure: 'text-success-dark', unsure: 'text-amber-dark', low: 'text-danger-ink' }

// Facts about this conversation, worked out from the messages already on
// screen (nothing new is recorded). Sits beside the log: who has spoken
// how much, how far to trust the recognized signs, what gets used most,
// the pace, and the signs worth a second look (each jumps to its message).
export default function ConversationStats({ messages, elapsedSeconds, onShowMessage, className = '' }: {
  messages: ConversationMessage[]
  elapsedSeconds: number
  onShowMessage: (id: string) => void
  className?: string
}) {
  // Re-render every 15 s so "last message" stays true while nobody talks.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])

  const signs = messages.filter(m => m.source === 'sign')
  const staff = messages.length - signs.length
  const scored = signs.filter((m): m is ConversationMessage & { confidence: number } => typeof m.confidence === 'number')
  const average = scored.length ? Math.round(scored.reduce((sum, m) => sum + m.confidence, 0) / scored.length) : null
  const bands: Record<ConfidenceBand, number> = { sure: 0, unsure: 0, low: 0 }
  scored.forEach(m => { bands[confidenceBand(m.confidence)] += 1 })
  const corrected = signs.filter(m => m.correctedFrom).length

  const topSigns = top(signs.map(m => m.text), 5)
  const topPhrases = top(messages.filter(m => m.source === 'phrase').map(m => m.text), 3)
  const minutes = Math.max(elapsedSeconds / 60, 1)
  const perMinute = messages.length / minutes
  const last = messages[messages.length - 1]
  const sinceLast = last ? Math.max(0, Math.round((now - Date.parse(last.timestamp)) / 1000)) : null
  const attention = scored.filter(m => !m.correctedFrom && confidenceBand(m.confidence) !== 'sure').slice(-3).reverse()
  const signerShare = messages.length ? Math.round((signs.length / messages.length) * 100) : 0

  return (
    <section aria-labelledby="conversation-stats-heading" className={`live-card flex min-h-0 flex-col gap-5 overflow-y-auto rounded-xl2 border border-border bg-surface p-4 sm:p-5 custom-scrollbar ${className}`}>
      <h2 id="conversation-stats-heading" className="live-card-head -mx-4 -mt-4 flex min-h-[4.25rem] items-center px-4 text-xl font-bold text-ink sm:-mx-5 sm:-mt-5 sm:px-5">{t("Statistics")}</h2>

      <Group title={t("Overview")}>
        <Row label={t("Duration")} value={formatElapsedTime(elapsedSeconds)} />
        <Row label={t("Messages")} value={String(messages.length)} />
        <div className="mt-1">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-sky" aria-hidden="true">
            <div className="bg-trust transition-[width] duration-300 ease-out" style={{ width: `${signerShare}%` }} />
            <div className="flex-1 bg-border-strong" />
          </div>
          <p className="mt-1.5 flex justify-between text-sm text-text-2">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-trust" aria-hidden="true" /><Hand aria-hidden="true" />{t("Signer {n}", { n: signs.length })}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-border-strong" aria-hidden="true" /><MessageSquare aria-hidden="true" />{t("Staff {n}", { n: staff })}</span>
          </p>
        </div>
      </Group>

      <Group title={t("Recognition")}>
        <Row label={t("Average confidence")}
          value={average === null ? '—' : `${t(CONFIDENCE_BAND_WORD[confidenceBand(average)])} · ${average}%`}
          valueClass={average === null ? undefined : BAND_TEXT[confidenceBand(average)]} />
        {(['sure', 'unsure', 'low'] as const).map(band => (
          <Row key={band} label={<span className="inline-flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${BAND_DOT[band]}`} aria-hidden="true" />{t(CONFIDENCE_BAND_WORD[band])}</span>}
            value={String(bands[band])} />
        ))}
        <Row label={t("Corrected")} value={String(corrected)} />
      </Group>

      <Group title={t("Pace")}>
        <Row label={t("Messages per minute")} value={perMinute.toFixed(1)} />
        <Row label={t("Last message")} value={sinceLast === null ? '—' : sinceLast < 60 ? t("Just now") : t("{n} min ago", { n: Math.floor(sinceLast / 60) })} />
      </Group>

      <Group title={t("Most used signs")}>
        {topSigns.length ? (
          <ol className="flex flex-col gap-1">
            {topSigns.map(([text, count]) => <Row key={text} as="li" label={text} value={`× ${count}`} />)}
          </ol>
        ) : <Empty>{t("No signs yet.")}</Empty>}
      </Group>

      <Group title={t("Quick phrases used")}>
        {topPhrases.length ? (
          <div className="flex flex-wrap gap-1.5">
            {/* Read-only: a hover tint and a tooltip, no click (sending happens in Avatar and reply). */}
            {topPhrases.map(([text, count]) => (
              <span key={text} title={t("Used {n} times", { n: count })}
                className="inline-flex min-h-8 cursor-default items-center rounded-md border border-border bg-signal-light px-2.5 py-1 text-sm font-medium text-signal-ink transition-colors duration-150 hover:bg-signal-light-hover">
                {t(text)} · {count}×
              </span>
            ))}
          </div>
        ) : <Empty>{t("No quick phrases yet.")}</Empty>}
      </Group>

      <Group title={t("Needs a second look")}>
        {attention.length ? (
          <ul className="flex flex-col gap-1.5">
            {attention.map(m => {
              const band = confidenceBand(m.confidence)
              return (
                <li key={m.id}>
                  <button type="button" onClick={() => onShowMessage(m.id)}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-border bg-surface px-3 text-left text-base hover:bg-sky">
                    <AlertTriangle aria-hidden="true" className={BAND_TEXT[band]} />
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink">{m.text}</span>
                    <span className={`text-sm font-semibold ${BAND_TEXT[band]}`}>{t(CONFIDENCE_BAND_WORD[band])} · {Math.round(m.confidence)}%</span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : <Empty>{t("Nothing to check.")}</Empty>}
      </Group>
    </section>
  )
}

function top(values: string[], n: number): [string, number][] {
  const counts = new Map<string, number>()
  values.forEach(v => counts.set(v, (counts.get(v) ?? 0) + 1))
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n)
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-sm font-semibold text-text-2">{title}</h3>
      {children}
    </div>
  )
}

function Row({ label, value, valueClass = 'text-ink', as: Tag = 'div' }: { label: React.ReactNode; value: string; valueClass?: string; as?: 'div' | 'li' }) {
  return (
    <Tag className="flex items-baseline justify-between gap-3 text-base">
      <span className="min-w-0 truncate text-text-2">{label}</span>
      <span className={`shrink-0 font-semibold tabular-nums ${valueClass}`}>{value}</span>
    </Tag>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-base text-text-2">{children}</p>
}
