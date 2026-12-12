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
// Exactly one window tall: nothing scrolls on a PC screen.
export default function HomePage() {
  return (
    <Page className="flex flex-col lg:h-[calc(100dvh-2*var(--main-pad))]">
      <PageHeader title={t(getGreeting(new Date().getHours()))} actions={<HeaderClock />} />

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(360px,1fr)]">
        <section aria-labelledby="home-about-title" className="flex min-h-0 flex-col rounded-xl2 border border-border bg-surface px-6 py-7 sm:px-10 sm:py-10">
          {/* The intro sits centred in the space above the steps on tall screens. */}
          <div className="my-auto">
          <h2 id="home-about-title" className="max-w-[18ch] text-balance font-display text-4xl font-bold leading-[1.1] tracking-[-0.02em] text-ink 2xl:text-5xl">
            {t('Talk with a Deaf signer, without an interpreter.')}
          </h2>
          <p className="mt-4 max-w-[60ch] text-lg leading-relaxed text-text-2">
            {t('SignSync turns Filipino Sign Language into text and speech, and turns spoken or typed replies into text and an avatar that signs. Both people share one screen.')}
          </p>

          <ul className="mt-8 grid gap-6 md:grid-cols-3 md:gap-8 [@media(max-height:820px)]:mt-6">
            {features.map(({ icon: Icon, title, text }) => (
              <li key={title}>
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-tint text-trust" aria-hidden="true">
                  <Icon size={22} />
                </span>
                <h3 className="mt-3 text-lg font-bold text-ink">{t(title)}</h3>
                <p className="mt-1 text-base leading-relaxed text-text-2">{t(text)}</p>
              </li>
            ))}
          </ul>
          </div>

          <div className="pt-8 [@media(max-height:820px)]:hidden">
            <h3 className="text-base font-semibold text-text-2">{t('How a conversation works')}</h3>
            <ol className="mt-3 grid gap-4 border-t border-border pt-4 md:grid-cols-3 md:gap-8">
              {steps.map((step, index) => (
                <li key={step.title} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border-strong text-sm font-bold tabular-nums text-ink" aria-hidden="true">{index + 1}</span>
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
