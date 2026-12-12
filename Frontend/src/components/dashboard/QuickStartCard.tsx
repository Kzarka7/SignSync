import { useNavigate } from 'react-router-dom'
import { ArrowRight, Camera, PersonStanding, Sun } from 'lucide-react'
import Button from '../shared/Button'
import { t } from '../../i18n'

// SignSync runs at a school, so there is no setting to choose. In its place:
// the three things that make recognition work, checked before starting.
const checks = [
  { icon: Camera, text: 'The camera faces the signer', why: 'Recognition reads the hands, face and shoulders.' },
  { icon: PersonStanding, text: 'Both shoulders and hands are in view', why: 'Signs at the edge of the picture are missed.' },
  { icon: Sun, text: 'The room is well lit', why: 'In dim light, hands are harder to track.' },
]

// Home's one main action, the right-hand column. Fills the height it is
// given; the Start button sits at the foot, full width, easy to find.
export default function QuickStartCard() {
  const navigate = useNavigate()

  return (
    <section className="home-start relative flex min-h-0 flex-col overflow-hidden rounded-xl2 px-6 py-7 text-white sm:px-8 sm:py-8" aria-labelledby="quick-start-title">
      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full border border-white/10" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-24 -right-20 h-72 w-72 rounded-full border border-white/10" aria-hidden="true" />

      <div className="relative">
        <h2 id="quick-start-title" className="font-display text-3xl font-extrabold tracking-[-0.02em]">{t("Start a conversation")}</h2>
        <p className="mt-2 text-lg leading-relaxed text-on-trust-soft">
          {t("One session, both directions. SignSync listens and watches at the same time.")}
        </p>

        <h3 className="mb-3 mt-6 text-base font-semibold text-white">{t("Before you start")}</h3>
        <ul className="grid gap-2.5">
          {checks.map(({ icon: Icon, text, why }) => (
            <li key={text} className="home-check flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.07] px-4 py-3 text-base text-white">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface text-trust-mid shadow-sm" aria-hidden="true"><Icon size={20} strokeWidth={2.25} /></span>
              <span className="min-w-0">
                <span className="block font-semibold items-center">{t(text)}</span>
                <span className="block leading-relaxed text-on-trust-soft [@media(max-height:820px)]:hidden">{t(why)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="relative mt-auto pt-6">
      <Button
        variant="primary"
        className="min-h-14 w-full justify-center shadow-[0_12px_28px_-12px_rgb(0_0_0/0.55)] !rounded-xl !border-none !bg-white !px-6 !text-lg !font-bold !text-trust-deep hover:!bg-trust-light focus-visible:outline-white"
        onClick={() => navigate('/setup')}
      >
        {t("Start Conversation")}
        <ArrowRight size={20} />
      </Button>
      </div>
    </section>
  )
}
