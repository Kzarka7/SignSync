import { useState, type ReactNode } from 'react'
import { t } from '../../i18n'

// Small chart pieces for the statistics Dashboard, in plain HTML so they
// follow the tokens, Large text and High contrast. Each chart also has a
// screen-reader table with the same numbers (dataviz: a table view exists).

export function StatPanel({ title, description, children, className = '', titleId }: {
  title: string
  description?: string
  children: ReactNode
  className?: string
  titleId: string
}) {
  return (
    <section aria-labelledby={titleId} className={`tint-card min-w-0 rounded-xl2 p-4 sm:p-5 ${className}`}>
      <h2 id={titleId} className="text-xl font-bold text-ink">{title}</h2>
      {description && <p className="mt-1 text-base leading-relaxed text-text-2">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-border bg-surface px-4 py-5 text-base leading-relaxed text-text-2">{children}</p>
}

// The figures are "relative" so their screen-reader tables (sr-only, absolute)
// stay inside the chart instead of stretching the whole page (blank scroll).
export interface ColumnDatum { key: string; label: string; short: string; value: number; detail?: string }

// Vertical bars from a baseline, one series, with a hover/focus tooltip.
// `every` thins the axis labels when there are many columns.
export function ColumnChart({ data, caption, valueLabel, every = 1, height = 160 }: {
  data: ColumnDatum[]
  caption: string
  valueLabel: string
  every?: number
  height?: number
}) {
  const [active, setActive] = useState<string | null>(null)
  const max = Math.max(1, ...data.map(d => d.value))
  const activeDatum = data.find(d => d.key === active)
  // Keep the tooltip inside the chart: near an edge it hangs inward.
  const activeAt = activeDatum ? (data.indexOf(activeDatum) + 0.5) / data.length : 0.5
  const tipShift = activeAt < 0.2 ? '-translate-x-4' : activeAt > 0.8 ? '-translate-x-[calc(100%-1rem)]' : '-translate-x-1/2'
  return (
    <figure className="relative m-0">
      <div className="relative">
        {/* Gridlines: the top value and the baseline. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-end" aria-hidden="true">
          <span className="text-sm tabular-nums text-text-2">{max}</span>
        </div>
        <div
          className="flex items-end gap-[2px] border-b border-border-strong pt-6"
          style={{ height: `${height}px` }}
          onMouseLeave={() => setActive(null)}
          aria-hidden="true"
        >
          {data.map(d => (
            <div
              key={d.key}
              className="group relative flex h-full min-w-0 flex-1 items-end"
              onMouseEnter={() => setActive(d.key)}
            >
              <div
                className={`w-full rounded-t-[4px] ${active === d.key ? 'bg-ink' : 'bg-trust'}`}
                style={{ height: d.value ? `max(${(d.value / max) * 100}%, 3px)` : 0 }}
              />
            </div>
          ))}
        </div>
        {activeDatum && (
          <div
            className={`pointer-events-none absolute top-0 z-10 whitespace-nowrap ${tipShift} rounded-lg border border-border bg-surface px-3 py-2 text-sm shadow-lg`}
            style={{ left: `${((data.indexOf(activeDatum) + 0.5) / data.length) * 100}%` }}
            aria-hidden="true"
          >
            <span className="block font-semibold text-ink">{activeDatum.label}</span>
            <span className="block tabular-nums text-text-2">{activeDatum.value} {valueLabel}{activeDatum.detail ? ` · ${activeDatum.detail}` : ''}</span>
          </div>
        )}
        {/* Labels centred under their column, never cut: only every n-th is shown. */}
        <div className="relative mt-1.5 h-5" aria-hidden="true">
          {data.map((d, i) => i % every === 0 && (
            <span
              key={d.key}
              className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-sm tabular-nums text-text-2"
              style={{ left: `${((i + 0.5) / data.length) * 100}%` }}
            >
              {d.short}
            </span>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {data.map(d => (
            <tr key={d.key}><th scope="row">{d.label}</th><td>{d.value} {valueLabel}{d.detail ? `, ${d.detail}` : ''}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

export interface RowDatum { key: string; label: ReactNode; title?: string; value: number; text: string; barClass?: string; aside?: ReactNode }

// Horizontal bars with the value written at the end: ranked lists.
export function BarRows({ data, max: maxIn, wideLabels = false }: { data: RowDatum[]; max?: number; wideLabels?: boolean }) {
  const max = Math.max(1, maxIn ?? Math.max(0, ...data.map(d => d.value)))
  return (
    // One grid for every row, so bars and values line up down the list.
    <ul className={`grid items-center gap-x-3 gap-y-3 ${wideLabels ? 'grid-cols-[minmax(0,1.4fr)_minmax(4rem,1fr)_auto]' : 'grid-cols-[minmax(6rem,9rem)_minmax(0,1fr)_auto]'}`}>
      {data.map(d => (
        <li key={d.key} className="contents">
          <span className="min-w-0 truncate text-base font-semibold text-ink" title={d.title}>{d.label}</span>
          <span className="h-3 min-w-0 rounded-full bg-muted" aria-hidden="true">
            <span
              className={`block h-full rounded-full ${d.barClass ?? 'bg-trust'}`}
              style={{ width: d.value ? `max(${(d.value / max) * 100}%, 6px)` : 0 }}
            />
          </span>
          <span className="flex items-center gap-3 justify-self-end whitespace-nowrap text-base tabular-nums text-text-2">
            {d.text}
            {d.aside}
          </span>
        </li>
      ))}
    </ul>
  )
}

export interface Segment { key: string; label: string; value: number; color: string; detail?: string }

// One stacked bar (parts of a whole) with a legend that names every part,
// its count and share, so colour is never the only cue.
export function StackedBar({ segments, caption }: { segments: Segment[]; caption: string }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0)
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0)
  return (
    <figure className="relative m-0">
      <div className="flex h-8 gap-[2px] overflow-hidden rounded-lg bg-muted" aria-hidden="true">
        {segments.filter(s => s.value > 0).map(s => (
          <span key={s.key} className="h-full" style={{ flexGrow: s.value, background: s.color }} title={`${s.label}: ${s.value}`} />
        ))}
      </div>
      <figcaption className="sr-only">{caption}</figcaption>
      <ul className="mt-4 grid gap-2.5">
        {segments.map(s => (
          <li key={s.key} className="flex items-center gap-2.5 text-base">
            <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: s.color }} aria-hidden="true" />
            <span className="min-w-0 flex-1 text-ink">{s.label}{s.detail && <span className="block text-sm text-text-2">{s.detail}</span>}</span>
            <span className="tabular-nums text-text-2">{s.value} · {pct(s.value)}%</span>
          </li>
        ))}
      </ul>
    </figure>
  )
}
