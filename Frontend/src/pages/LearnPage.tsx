import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Search } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import Card from '../components/shared/Card'
import Dropdown from '../components/shared/Dropdown'
import AvatarView from '../components/avatar/AvatarView'
import type { AvatarEngine } from '../services/avatar/avatarEngine'
import { findSignLabels } from '../services/dataset/signLabelSearch'
import {
  ALPHABET_LABELS, AVATAR_CLIP_LABELS, SIGN_CATEGORIES, categoryOf, relatedSigns, signFilipino, signMeaning,
} from '../services/signs/signCatalog'
import { scrollBehavior } from '../utils/scrollBehavior'
import { t } from '../i18n'

const pretty = (label: string) => label.replace(/_/g, ' ')
// Signs and the alphabet in one list (every one has an avatar clip); the alphabet is the last category.
const ALPHABET_TITLE = 'Alphabet A–Z'
const ALL_LABELS: readonly string[] = AVATAR_CLIP_LABELS
const LETTERS = new Set(ALPHABET_LABELS)
const CATEGORIES = [...SIGN_CATEGORIES.map(c => ({ title: c.title, labels: c.labels })), { title: ALPHABET_TITLE, labels: ALPHABET_LABELS }]

const LEARN_SPEEDS = [0.75, 1, 1.25] as const
type LearnSpeed = (typeof LEARN_SPEEDS)[number]
const GROUP = 'flex flex-nowrap items-center gap-1 rounded-xl border border-white/15 bg-white/5 p-1'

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
  const [selected, setSelected] = useState<string>('HELLO')
  const detail = useRef<HTMLElement>(null)
  // 3D avatar: plays the selected sign once. null = sign card (setting off, no WebGL, loading).
  const [engine, setEngine] = useState<AvatarEngine | null>(null)
  const [learnSpeed, setLearnSpeed] = useState<LearnSpeed>(1)
  const [mirror, setMirror] = useState(false)
  const [replays, setReplays] = useState(0)
  const speedRef = useRef(learnSpeed)
  speedRef.current = learnSpeed

  const labels = ALL_LABELS
  const visible = useMemo(() => {
    const searched = query.trim() ? new Set(findSignLabels([...labels], query)) : null
    return new Set(labels.filter(label => !searched || searched.has(label)))
  }, [labels, query])
  const groups = CATEGORIES
    .filter(c => category === 'all' || c.title === category)
    .map(c => ({ title: c.title, labels: c.labels.filter(l => visible.has(l)) }))
    .filter(c => c.labels.length > 0)

  function choose(label: string) {
    setSelected(label)
    // Below lg the details sit above the list: bring them into view.
    if (window.matchMedia('(max-width: 1023px)').matches) detail.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' })
  }

  const isLetter = LETTERS.has(selected)
  const related = isLetter ? [] : relatedSigns(selected)

  // Each sign plays once when chosen (so Replay has a purpose); anything without a clip rests.
  // phase: playing -> ended (Replay spins once to show it can play again), or paused by the user.
  const playable = Boolean(engine?.has(selected))
  const [phase, setPhase] = useState<'playing' | 'paused' | 'ended'>('playing')
  const [spins, setSpins] = useState(0)
  useEffect(() => {
    if (!engine) return
    if (!engine.has(selected)) { engine.stop(); return }
    setPhase('playing')
    engine.play([selected], { speed: speedRef.current, onFinished: () => { setPhase('ended'); setSpins(n => n + 1) } })
  }, [engine, selected, replays])
  // Pause freezes the clip in place (speed 0).
  useEffect(() => { engine?.setSpeed(phase === 'paused' ? 0 : learnSpeed) }, [engine, learnSpeed, phase])
  function replay() { setReplays(n => n + 1); setSpins(n => n + 1) }
  function playPause() {
    if (phase === 'ended') replay()
    else setPhase(phase === 'paused' ? 'playing' : 'paused')
  }
  // Controls sit on the dark stage: light outline buttons, the chosen one solid white. 44 px tall.
  const chip = (on: boolean) => `flex h-11 items-center justify-center gap-1.5 rounded-lg border px-4 text-base font-semibold transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none ${on ? 'border-white bg-white text-trust' : 'border-white/25 bg-white/10 text-white hover:bg-white/20'}`

  return (
    <Page>
      <PageHeader title={t("Learn signs")} description={t("Look up a sign, see what it means, and watch the avatar sign it.")} />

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
                      className={`relative flex h-full min-h-[6.5rem] w-full flex-col items-center justify-center gap-1 rounded-xl border px-4 py-3.5 text-center transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.98] motion-reduce:transition-none ${selected === label ? 'border-signal bg-signal-light' : 'border-border bg-white hover:border-trust/40 hover:bg-trust/5'}`}>
                      {/* The word in the chosen language, all caps; its counterpart small and faint below. */}
                      <span className="font-display text-xl font-bold uppercase tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">{cardWord(label)}</span>
                      {cardOther(label) && <span className="text-sm uppercase tracking-wide text-text-2/60 [overflow-wrap:anywhere]">{cardOther(label)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <aside ref={detail} className="order-first scroll-mt-4 lg:order-none lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto custom-scrollbar" aria-label={t('Sign {sign}', { sign: pretty(selected) })}>
          <Card className="tint-card overflow-hidden !p-0">
            {/* The same stage backdrop as Live, so the mannequin looks the same in both places. It runs
                from edge to edge of the card, so no sign is cut off; only the text below has padding. */}
            <div className="live-stage pb-5">
              <AvatarView label={selected} size="lg" onEngine={setEngine} mirror={mirror} view="front" onDark />
              {/* Three groups that never split: speed, view (front or mirrored), and playback (Replay, Play/Pause). */}
              {engine && playable && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5 px-3" aria-label={t("Avatar controls")}>
                  <div role="group" aria-label={t('Speed')} className={GROUP}>
                    {LEARN_SPEEDS.map(s => (
                      <button key={s} type="button" aria-pressed={learnSpeed === s} onClick={() => setLearnSpeed(s)} className={chip(learnSpeed === s)}>{s}x</button>
                    ))}
                  </div>
                  <div role="group" aria-label={t('View')} className={GROUP}>
                    <button type="button" aria-pressed={!mirror} onClick={() => setMirror(false)} className={chip(!mirror)}>{t('Front')}</button>
                    <button type="button" aria-pressed={mirror} onClick={() => setMirror(true)} className={chip(mirror)}
                      title={t("Mirror the avatar for left-handed signing")}>{t('Mirror')}</button>
                  </div>
                  <div role="group" aria-label={t('Playback')} className={GROUP}>
                    <button type="button" onClick={replay} className={`${chip(false)} w-11 !px-0`}
                      aria-label={t("Replay")} title={t("Play the sign again from the start")}>
                      {/* Spins once when the sign ends (it can play again) and on each replay. */}
                      <RotateCcw key={spins} size={20} aria-hidden="true" className={spins > 0 ? 'replay-spin' : undefined} />
                    </button>
                    <button type="button" onClick={playPause} className={`${chip(false)} w-11 !px-0`}
                      aria-label={phase === 'playing' ? t('Pause') : t('Play')} title={phase === 'playing' ? t('Pause') : t('Play')}>
                      {/* Play nudged 1 px right: its triangle sits left of the 24 px box. */}
                      {phase === 'playing' ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" className="translate-x-px" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="space-y-4 p-5">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-base">
                {!isLetter && <><dt className="text-text-2">{t("Meaning")}</dt><dd className="font-semibold text-ink">{signMeaning(selected)}</dd></>}
                {!isLetter && signFilipino(selected) && <><dt className="text-text-2">{t("Filipino")}</dt><dd className="font-semibold text-ink">{signFilipino(selected)}</dd></>}
                {!isLetter && categoryOf(selected) && <><dt className="text-text-2">{t("Category")}</dt><dd className="text-ink">{t(categoryOf(selected) ?? '')}</dd></>}
              </dl>
              {playable && <p className="text-sm leading-relaxed text-text-2">{t("The avatar is a preview: its signing is still being checked. Follow a signer when the two differ.")}</p>}
              {engine && !playable && <p className="text-base text-text-2">{t("The avatar has no animation for this one yet.")}</p>}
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
            </div>
          </Card>
        </aside>
      </div>
    </Page>
  )
}
