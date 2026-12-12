import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, FlipHorizontal2, RotateCcw, Search } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import Card from '../components/shared/Card'
import Button from '../components/shared/Button'
import Dropdown from '../components/shared/Dropdown'
import AvatarView from '../components/avatar/AvatarView'
import type { AvatarEngine, AvatarView as AvatarAngle } from '../services/avatar/avatarEngine'
import TryItPanel from '../components/signs/TryItPanel'
import { findSignLabels } from '../services/dataset/signLabelSearch'
import {
  ALPHABET_LABELS, AVATAR_SIGN_LABELS, SIGN_CATEGORIES, categoryOf, relatedSigns, signFilipino, signMeaning,
} from '../services/signs/signCatalog'
import { matchesProgress, readProgress, recordAttempt, type ProgressFilter } from '../services/signs/learnProgress'
import { scrollBehavior } from '../utils/scrollBehavior'
import { t } from '../i18n'

type Tab = 'signs' | 'alphabet'
const pretty = (label: string) => label.replace(/_/g, ' ')

export default function LearnPage() {
  const [tab, setTab] = useState<Tab>('signs')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ProgressFilter>('all')
  const [selected, setSelected] = useState<string>('HELLO')
  const [trying, setTrying] = useState(false)
  const [progress, setProgress] = useState(readProgress)
  const detail = useRef<HTMLElement>(null)
  // 3D avatar: loops the selected sign. null = sign card (setting off, no WebGL, loading).
  const [engine, setEngine] = useState<AvatarEngine | null>(null)
  const [learnSpeed, setLearnSpeed] = useState<0.5 | 1>(1)
  const [mirror, setMirror] = useState(false)
  const [angle, setAngle] = useState<AvatarAngle>('front')
  const [replays, setReplays] = useState(0)
  const speedRef = useRef(learnSpeed)
  speedRef.current = learnSpeed

  const labels = tab === 'signs' ? AVATAR_SIGN_LABELS : ALPHABET_LABELS
  const visible = useMemo(() => {
    const searched = query.trim() ? new Set(findSignLabels([...labels], query)) : null
    return new Set(labels.filter(label => (!searched || searched.has(label)) && matchesProgress(label, progress, filter)))
  }, [labels, query, filter, progress])
  const groups = tab === 'signs'
    ? SIGN_CATEGORIES.map(c => ({ title: c.title, labels: c.labels.filter(l => visible.has(l)) })).filter(c => c.labels.length > 0)
    : [{ title: 'Alphabet A–Z', labels: ALPHABET_LABELS.filter(l => visible.has(l)) }].filter(c => c.labels.length > 0)
  const passedCount = labels.filter(l => progress[l]?.passedAt).length

  function choose(label: string) {
    setSelected(label)
    setTrying(false)
    // Below lg the details sit above the list: bring them into view.
    if (window.matchMedia('(max-width: 1023px)').matches) detail.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' })
  }
  function switchTab(next: Tab) {
    setTab(next)
    setQuery('')
    choose(next === 'signs' ? 'HELLO' : 'A')
  }

  const isLetter = tab === 'alphabet'
  const related = isLetter ? [] : relatedSigns(selected)
  const status = progress[selected]

  useEffect(() => {
    if (!engine) return
    if (isLetter || !engine.has(selected)) engine.stop()
    else engine.play([selected], { speed: speedRef.current, loop: true })
  }, [engine, selected, isLetter, replays])
  useEffect(() => { engine?.setSpeed(learnSpeed) }, [engine, learnSpeed])
  const chip = (on: boolean) => `flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold ${on ? 'border-signal bg-signal text-white' : 'border-border bg-white text-text-2 hover:bg-sky'}`

  return (
    <Page>
      <PageHeader title={t("Learn signs")} description={t("Look up a sign, see what it means, and practise it with your camera.")} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-lg border border-border bg-white p-1" role="tablist" aria-label={t("Sign sets")}>
          {(['signs', 'alphabet'] as const).map(value => (
            <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => switchTab(value)}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold ${tab === value ? 'bg-signal text-white' : 'text-text-2 hover:bg-sky'}`}>
              {value === 'signs' ? t('Signs ({n})', { n: AVATAR_SIGN_LABELS.length }) : t("Alphabet (A–Z)")}
            </button>
          ))}
        </div>
        <label className="relative min-w-[220px] flex-1 max-w-md">
          <span className="sr-only">{t("Search signs")}</span>
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-2" aria-hidden="true" />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder={isLetter ? t("Search a letter") : t("Search: thank you, mother, 5, I/Me…")}
            className="min-h-11 w-full rounded-lg border border-border bg-white py-2 pl-10 pr-3 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-signal" />
        </label>
        <Dropdown value={filter} onChange={v => setFilter(v as ProgressFilter)} ariaLabel={t("Show")} className="min-w-[170px]"
          options={[
            { label: t("All signs"), value: 'all' },
            { label: t("Not passed yet"), value: 'not-passed' },
            { label: t("Passed"), value: 'passed' },
          ]} />
        <span className="text-sm font-semibold text-text-2" role="status">{t('{n} of {total} passed', { n: passedCount, total: labels.length })}</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)] xl:grid-cols-[minmax(0,1fr)_minmax(380px,520px)]">
        <div className="min-w-0 space-y-4">
          {groups.length === 0 && <Card><p className="text-text-2">{t("No signs match. Try another word.")}</p></Card>}
          {groups.map(group => (
            <section key={group.title} aria-label={t(group.title)}>
              <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-text-2">{t(group.title)}</h2>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
                {group.labels.map(label => (
                  <li key={label}>
                    <button type="button" onClick={() => choose(label)} aria-pressed={selected === label}
                      className={`flex h-full w-full flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors ${selected === label ? 'border-signal bg-signal-light' : 'border-border bg-white hover:bg-sky'}`}>
                      <span className="flex w-full items-center gap-1 text-sm font-bold text-ink">
                        {pretty(label)}
                        {progress[label]?.passedAt && <CheckCircle2 size={14} className="ml-auto text-success" aria-label={t("Passed")} />}
                      </span>
                      {!isLetter && <span className="text-xs text-text-2">{signMeaning(label)}</span>}
                      {!isLetter && signFilipino(label) && <span className="text-xs text-text-2">{signFilipino(label)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <aside ref={detail} className="order-first scroll-mt-4 lg:order-none lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto custom-scrollbar" aria-label={t('Sign {sign}', { sign: pretty(selected) })}>
          <Card className="space-y-4">
            <div className="rounded-xl bg-gradient-to-b from-surface-tint to-signal-light py-6">
              <AvatarView label={selected} size="lg" onEngine={setEngine} mirror={mirror} view={angle} placeholder={isLetter} />
              {engine && !isLetter && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5" aria-label={t("Avatar controls")}>
                  {([0.5, 1] as const).map(s => (
                    <button key={s} type="button" aria-pressed={learnSpeed === s} onClick={() => setLearnSpeed(s)} className={chip(learnSpeed === s)}>{s}x</button>
                  ))}
                  <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
                  {(['front', 'side'] as const).map(a => (
                    <button key={a} type="button" aria-pressed={angle === a} onClick={() => setAngle(a)} className={chip(angle === a)}>
                      {a === 'front' ? t("Front") : t("Side")}
                    </button>
                  ))}
                  <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
                  <button type="button" aria-pressed={mirror} onClick={() => setMirror(m => !m)} className={chip(mirror)}
                    title={t("Mirror the avatar for left-handed signing")}>
                    <FlipHorizontal2 size={12} aria-hidden="true" />{t("Mirror")}
                  </button>
                  <button type="button" onClick={() => setReplays(n => n + 1)} className={chip(false)} title={t("Play the sign again from the start")}>
                    <RotateCcw size={12} aria-hidden="true" />{t("Replay")}
                  </button>
                </div>
              )}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-base">
              {!isLetter && <><dt className="text-text-2">{t("Meaning")}</dt><dd className="font-semibold text-ink">{signMeaning(selected)}</dd></>}
              {!isLetter && signFilipino(selected) && <><dt className="text-text-2">{t("Filipino")}</dt><dd className="font-semibold text-ink">{signFilipino(selected)}</dd></>}
              {!isLetter && categoryOf(selected) && <><dt className="text-text-2">{t("Category")}</dt><dd className="text-ink">{t(categoryOf(selected) ?? '')}</dd></>}
              <dt className="text-text-2">{t("Practice")}</dt>
              <dd className="text-ink">{status?.passedAt ? (status.attempts === 1 ? t('Passed · 1 try') : t('Passed · {n} tries', { n: status.attempts })) : status ? (status.attempts === 1 ? t('1 try, not passed yet') : t('{n} tries, not passed yet', { n: status.attempts })) : t("Not tried yet")}</dd>
            </dl>
            {!isLetter && <p className="text-sm leading-relaxed text-text-2">{t("The avatar is a preview: its signing is still being checked. Follow a signer when the two differ.")}</p>}
            {isLetter && <p className="text-base text-text-2">{t("The handshape video for each letter is coming. You can already practise with your camera.")}</p>}
            {related.length > 0 && (
              <div>
                <p className="mb-1.5 text-base text-text-2">{t("Related signs")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {related.map(label => (
                    <button key={label} type="button" onClick={() => choose(label)}
                      className="rounded-md border border-border bg-white px-2 py-1 text-xs font-semibold text-trust hover:bg-sky">{pretty(label)}</button>
                  ))}
                </div>
              </div>
            )}
            {!trying
              ? <Button type="button" variant="primary" onClick={() => setTrying(true)}>{t("Try it with my camera")}</Button>
              : <TryItPanel target={selected} mode={isLetter ? 'fingerspelling' : 'signs'}
                  onResult={passed => setProgress(recordAttempt(selected, passed))} />}
          </Card>
        </aside>
      </div>
    </Page>
  )
}
