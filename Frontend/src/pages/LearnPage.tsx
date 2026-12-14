import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, FlipHorizontal2, Pause, Play, RotateCcw, Search } from 'lucide-react'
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
  ALPHABET_LABELS, AVATAR_CLIP_LABELS, SIGN_CATEGORIES, categoryOf, relatedSigns, signFilipino, signMeaning,
} from '../services/signs/signCatalog'
import { matchesProgress, readProgress, recordAttempt, type ProgressFilter } from '../services/signs/learnProgress'
import { scrollBehavior } from '../utils/scrollBehavior'
import { t } from '../i18n'

const pretty = (label: string) => label.replace(/_/g, ' ')
// Signs and the alphabet in one list (every one has an avatar clip); the alphabet is the last category.
const ALPHABET_TITLE = 'Alphabet A–Z'
const ALL_LABELS: readonly string[] = AVATAR_CLIP_LABELS
const LETTERS = new Set(ALPHABET_LABELS)
const CATEGORIES = [...SIGN_CATEGORIES.map(c => ({ title: c.title, labels: c.labels })), { title: ALPHABET_TITLE, labels: ALPHABET_LABELS }]

export default function LearnPage() {
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  // Card language: English sign names by default, Filipino on request.
  const [cardLanguage, setCardLanguage] = useState<'en' | 'fil'>('en')
  const cardWord = (label: string) => (cardLanguage === 'fil' && !LETTERS.has(label) && signFilipino(label)) || pretty(label)
  // The other language, small and faint under the main word (none for letters, or when there is no Filipino word).
  const cardOther = (label: string) => {
    if (LETTERS.has(label) || !signFilipino(label)) return null
    return cardLanguage === 'fil' ? pretty(label) : signFilipino(label)
  }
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

  const labels = ALL_LABELS
  const visible = useMemo(() => {
    const searched = query.trim() ? new Set(findSignLabels([...labels], query)) : null
    return new Set(labels.filter(label => (!searched || searched.has(label)) && matchesProgress(label, progress, filter)))
  }, [labels, query, filter, progress])
  const groups = CATEGORIES
    .filter(c => category === 'all' || c.title === category)
    .map(c => ({ title: c.title, labels: c.labels.filter(l => visible.has(l)) }))
    .filter(c => c.labels.length > 0)
  const passedCount = labels.filter(l => progress[l]?.passedAt).length

  function choose(label: string) {
    setSelected(label)
    setTrying(false)
    // Below lg the details sit above the list: bring them into view.
    if (window.matchMedia('(max-width: 1023px)').matches) detail.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' })
  }

  const isLetter = LETTERS.has(selected)
  const related = isLetter ? [] : relatedSigns(selected)
  const status = progress[selected]

  // Signs and letters both loop their avatar clip; anything without a clip rests (never another sign).
  const playable = Boolean(engine?.has(selected))
  useEffect(() => {
    if (!engine) return
    if (!engine.has(selected)) engine.stop()
    else engine.play([selected], { speed: speedRef.current, loop: true })
  }, [engine, selected, replays])
  // Pause freezes the clip in place (speed 0); a new sign or Replay plays again.
  const [paused, setPaused] = useState(false)
  useEffect(() => { setPaused(false) }, [selected, replays])
  useEffect(() => { engine?.setSpeed(paused ? 0 : learnSpeed) }, [engine, learnSpeed, paused])
  // Controls sit on the dark stage: light outline chips, the chosen one solid white.
  const chip = (on: boolean) => `flex items-center gap-1 rounded-md border px-2.5 py-1 text-sm font-semibold transition-colors duration-150 ${on ? 'border-white bg-white text-trust' : 'border-white/25 bg-white/10 text-white hover:bg-white/20'}`

  return (
    <Page>
      <PageHeader title={t("Learn signs")} description={t("Look up a sign, see what it means, and practise it with your camera.")} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative min-w-[220px] flex-1 max-w-md">
          <span className="sr-only">{t("Search signs")}</span>
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-2" aria-hidden="true" />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder={t("Search: thank you, mother, 5, A…")}
            className="min-h-11 w-full rounded-lg border border-border bg-white py-2 pl-10 pr-3 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-signal" />
        </label>
        <div role="radiogroup" aria-label={t('Card language')} className="flex rounded-xl border border-border bg-sky p-1">
          {(['en', 'fil'] as const).map(lang => (
            <button key={lang} type="button" role="radio" aria-checked={cardLanguage === lang} onClick={() => setCardLanguage(lang)}
              title={lang === 'en' ? t('English') : t('Filipino')}
              className={`min-h-9 min-w-12 rounded-lg px-3 text-base font-semibold transition-colors duration-150 ease-out motion-reduce:transition-none ${cardLanguage === lang ? 'border border-border bg-surface text-signal-ink shadow-sm' : 'text-text-2 hover:text-ink'}`}>
              {lang === 'en' ? 'EN' : 'FIL'}
            </button>
          ))}
        </div>
        <Dropdown value={category} onChange={v => setCategory(v)} ariaLabel={t("Category")} className="min-w-[220px]"
          options={[
            { label: t("All categories"), value: 'all' },
            ...CATEGORIES.map(c => ({ label: `${t(c.title)} (${c.labels.length})`, value: c.title })),
          ]} />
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
            <section key={group.title} aria-label={t(group.title)} className="tint-card overflow-hidden rounded-xl2">
              <h2 className="tint-head flex items-center gap-2 px-4 py-3 text-xl font-bold text-ink">
                {t(group.title)}
                <span className="rounded-md bg-white/80 px-1.5 py-0.5 text-sm font-semibold text-trust tabular-nums">{group.labels.length}</span>
              </h2>
              {/* Bigger cards, at most four to a row (each at least 13rem wide). */}
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(max(13rem,calc((100%-2.25rem)/4)),1fr))] gap-3 p-4">
                {group.labels.map(label => (
                  <li key={label}>
                    <button type="button" onClick={() => choose(label)} aria-pressed={selected === label}
                      className={`relative flex h-full min-h-[6.5rem] w-full flex-col items-center justify-center gap-1 rounded-xl border px-4 py-3.5 text-center transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.98] motion-reduce:transition-none ${selected === label ? 'border-signal bg-signal-light' : progress[label]?.passedAt ? 'border-success/40 bg-success-light/60 hover:border-success' : 'border-border bg-white hover:border-trust/40 hover:bg-trust/5'}`}>
                      {/* The word in the chosen language, all caps; its counterpart small and faint below. */}
                      <span className="font-display text-xl font-bold uppercase tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">{cardWord(label)}</span>
                      {cardOther(label) && <span className="text-sm uppercase tracking-wide text-text-2/60 [overflow-wrap:anywhere]">{cardOther(label)}</span>}
                      {progress[label]?.passedAt && <CheckCircle2 size={20} className="absolute right-3 top-3 text-success" aria-label={t("Passed")} />}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <aside ref={detail} className="order-first scroll-mt-4 lg:order-none lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto custom-scrollbar" aria-label={t('Sign {sign}', { sign: pretty(selected) })}>
          <Card className="tint-card space-y-4">
            {/* The same stage backdrop as Live, so the mannequin looks the same in both places. */}
            <div className="live-stage rounded-xl px-3 py-6">
              <AvatarView label={selected} size="lg" onEngine={setEngine} mirror={mirror} view={angle} onDark />
              {/* Three groups that never split: speed, angle, and actions (Mirror, Replay, Play/Pause). */}
              {engine && playable && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2" aria-label={t("Avatar controls")}>
                  <div role="group" aria-label={t('Speed')} className="flex flex-nowrap items-center gap-1 rounded-lg border border-white/15 bg-white/5 p-1">
                    {([0.5, 1] as const).map(s => (
                      <button key={s} type="button" aria-pressed={learnSpeed === s} onClick={() => setLearnSpeed(s)} className={chip(learnSpeed === s)}>{s}x</button>
                    ))}
                  </div>
                  <div role="group" aria-label={t('View')} className="flex flex-nowrap items-center gap-1 rounded-lg border border-white/15 bg-white/5 p-1">
                    {(['front', 'side'] as const).map(a => (
                      <button key={a} type="button" aria-pressed={angle === a} onClick={() => setAngle(a)} className={chip(angle === a)}>
                        {a === 'front' ? t("Front") : t("Side")}
                      </button>
                    ))}
                  </div>
                  <div role="group" aria-label={t('Playback')} className="flex flex-nowrap items-center gap-1 rounded-lg border border-white/15 bg-white/5 p-1">
                    <button type="button" aria-pressed={mirror} onClick={() => setMirror(m => !m)} className={chip(mirror)}
                      title={t("Mirror the avatar for left-handed signing")}>
                      <FlipHorizontal2 size={12} aria-hidden="true" />{t("Mirror")}
                    </button>
                    <button type="button" onClick={() => setReplays(n => n + 1)} className={chip(false)} title={t("Play the sign again from the start")}>
                      <RotateCcw size={12} aria-hidden="true" />{t("Replay")}
                    </button>
                    {/* Icon only: same 30 px height as the text buttons, a square-ish 36 px wide, icon centred. */}
                    <button type="button" onClick={() => setPaused(p => !p)} className={`${chip(false)} h-[30px] w-9 justify-center !px-0`}
                      aria-label={paused ? t('Play') : t('Pause')} title={paused ? t('Play') : t('Pause')}>
                      {/* Play nudged 1 px right: its triangle sits left of the 24 px box. */}
                      {paused ? <Play size={14} aria-hidden="true" className="translate-x-px" /> : <Pause size={14} aria-hidden="true" />}
                    </button>
                  </div>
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
            {playable && <p className="text-sm leading-relaxed text-text-2">{t("The avatar is a preview: its signing is still being checked. Follow a signer when the two differ.")}</p>}
            {engine && !playable && <p className="text-base text-text-2">{t("The avatar has no animation for this one yet. You can already practise with your camera.")}</p>}
            {related.length > 0 && (
              <div>
                <p className="mb-1.5 text-base text-text-2">{t("Related signs")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {related.map(label => (
                    <button key={label} type="button" onClick={() => choose(label)}
                      className="rounded-md border border-border bg-white px-2.5 py-1 text-sm font-semibold text-trust hover:bg-sky">{pretty(label)}</button>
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
