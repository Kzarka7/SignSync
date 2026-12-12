import { Hand, MessageSquareText, ShieldCheck, type LucideIcon } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import QuickStartCard from '../components/dashboard/QuickStartCard'
import HeaderClock from '../components/dashboard/HeaderClock'
import { t } from '../i18n'

// Morning 5-11, Afternoon 12-16, Evening 17-20, Night 21-4 (wraps past midnight).
function getGreeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning'
  if (hour >= 12 && hour < 17) return 'Good afternoon'
  if (hour >= 17 && hour < 21) return 'Good evening'
  return 'Good night'
}

// What SignSync does, in three plain claims (PRODUCT.md, Purpose and Positioning).
const features: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Hand, title: 'Signs to words', text: 'The camera reads Filipino Sign Language and shows each sign as text, read aloud if you like.' },
  { icon: MessageSquareText, title: 'Words to signs', text: 'Speak or type a reply. It shows as text and the avatar signs it.' },
  { icon: ShieldCheck, title: 'Stays on this PC', text: 'Camera video and microphone audio are not recorded or saved.' },
]

const steps = [
  { title: 'Set up', text: 'SignSync checks the camera and microphone.' },
  { title: 'Talk', text: 'Sign, speak or type. Both people read the same screen.' },
  { title: 'Look back', text: 'The transcript is saved in History.' },
]

// The page the app opens on, laid out like a website's front page: a top
// bar, what SignSync is on the left, and the one action on the right.
// Exactly one window tall: nothing scrolls on a PC screen. Palette: Harbor
// Mist (DESIGN.md tokens trust-light / trust-soft / trust-mid / trust-night).
export default function HomePage() {
  return (
    <Page className="relative isolate flex flex-col lg:h-[calc(100dvh-2*var(--main-pad))]">
      <div className="home-backdrop" aria-hidden="true" />

      <PageHeader className="home-surface" title={t(getGreeting(new Date().getHours()))} actions={<HeaderClock />} />

      <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(360px,1fr)]">
        <section aria-labelledby="home-about-title" className="home-surface home-panel relative flex min-h-0 flex-col overflow-hidden rounded-xl2">
          {/* Crisp rings in the corner: geometry, not a picture (craft floor). */}
          <svg className="pointer-events-none absolute -right-28 -top-28 h-[28rem] w-[28rem] text-trust-mid" viewBox="0 0 400 400" aria-hidden="true">
            {[70, 115, 160, 200].map((r, i) => (
              <circle key={r} cx="200" cy="200" r={r} fill="none" stroke="currentColor" strokeOpacity={0.14 - i * 0.025} strokeWidth="1.5" />
            ))}
          </svg>

          {/* The intro sits centred in the space above the steps band on tall screens. */}
          <div className="relative my-auto px-6 py-7 sm:px-10 sm:py-9">
            <h2 id="home-about-title" className="max-w-[17ch] text-balance font-display text-4xl font-extrabold leading-[1.05] tracking-[-0.03em] text-ink 2xl:text-5xl">
              {t('Talk with a Deaf signer,')}{' '}
              <span className="text-trust-mid">{t('without an interpreter.')}</span>
            </h2>
            <p className="mt-5 max-w-[58ch] text-lg leading-relaxed text-text-2">
              {t('SignSync turns Filipino Sign Language into text and speech, and turns spoken or typed replies into text and an avatar that signs. Both people share one screen.')}
            </p>

            <ul className="mt-9 grid gap-6 md:grid-cols-3 md:gap-0 md:divide-x md:divide-trust-soft [@media(max-height:820px)]:mt-6">
              {features.map(({ icon: Icon, title, text }, index) => (
                <li key={title} className={index === 0 ? 'md:pr-5 2xl:pr-7' : index === 1 ? 'md:px-5 2xl:px-7' : 'md:pl-5 2xl:pl-7'}>
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-trust-light text-trust-mid ring-1 ring-inset ring-trust-soft" aria-hidden="true">
                    <Icon size={22} strokeWidth={2.25} />
                  </span>
                  <h3 className="mt-4 font-display text-lg font-bold tracking-[-0.01em] text-ink">{t(title)}</h3>
                  <p className="mt-1 text-base leading-relaxed text-text-2">{t(text)}</p>
                </li>
              ))}
            </ul>
          </div>

          {/* How a conversation works: a Harbor Mist band across the foot of the panel. */}
          <div className="relative bg-trust-light px-6 py-5 sm:px-10 [@media(max-height:820px)]:hidden">
            <h3 className="text-base font-semibold text-trust-mid">{t('How a conversation works')}</h3>
            <ol className="mt-3 grid gap-4 md:grid-cols-3 md:gap-7">
              {steps.map((step, index) => (
                <li key={step.title} className="flex gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface font-display text-sm font-bold tabular-nums text-trust-mid shadow-sm" aria-hidden="true">{index + 1}</span>
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-ink">{t(step.title)}</p>
                    <p className="text-base leading-relaxed text-text-2">{t(step.text)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <QuickStartCard />
      </div>
    </Page>
  )
}
