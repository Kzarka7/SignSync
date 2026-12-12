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

// What happens in a conversation, in order: a quiet footer of the card.
const steps = [
  { title: 'Set up', text: 'SignSync checks the camera and microphone.' },
  { title: 'Talk', text: 'The signer signs to the camera. The hearing person speaks or types, and the avatar signs the reply.' },
  { title: 'Look back', text: 'When you end the conversation, its transcript is saved in History.' },
]

// Home's one main action. Fills the height it is given: the start part at
// the top, how a conversation works pinned to the bottom.
export default function QuickStartCard() {
  const navigate = useNavigate()

  return (
    <section className="relative flex min-h-full flex-col overflow-hidden rounded-xl2 bg-gradient-to-br from-trust to-trust-deep px-5 py-6 text-white shadow-sm sm:px-8 sm:py-8" aria-labelledby="quick-start-title">
      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full border border-white/10" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-32 right-24 h-64 w-64 rounded-full bg-signal/15" aria-hidden="true" />

      <div className="relative">
        <h2 id="quick-start-title" className="font-display text-3xl font-bold tracking-tight">{t("Start a conversation")}</h2>
        <p className="mt-2 max-w-2xl text-lg leading-relaxed text-on-trust-soft">
          {t("One session, both directions. SignSync listens and watches at the same time, so no one has to switch modes mid-sentence.")}
        </p>

        <h3 className="mb-3 mt-7 text-base font-semibold text-white [@media(max-height:860px)]:mt-5">{t("Before you start")}</h3>
        <ul className="grid gap-2.5 2xl:grid-cols-3">
          {checks.map(({ icon: Icon, text, why }) => (
            <li key={text} className="flex items-start gap-3 rounded-xl border border-white/15 bg-white/10 px-4 py-3.5 text-base text-white 2xl:flex-col 2xl:gap-4 2xl:px-5 2xl:py-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15" aria-hidden="true"><Icon size={20} /></span>
              <span className="min-w-0">
                <span className="block font-semibold">{t(text)}</span>
                <span className="block leading-relaxed text-on-trust-soft">{t(why)}</span>
              </span>
            </li>
          ))}
        </ul>

        <Button
          variant="primary"
          className="mt-7 [@media(max-height:860px)]:mt-5 min-h-12 !rounded-xl !border-none !bg-white !px-6 !text-base !text-trust hover:!bg-white/90 focus-visible:outline-white"
          onClick={() => navigate('/setup')}
        >
          {t("Start Conversation")}
          <ArrowRight size={18} />
        </Button>
      </div>

      {/* Short windows (under 860 px tall) drop this footer so Home fits one screen. */}
      <div className="relative mt-auto pt-8 [@media(max-height:860px)]:hidden">
        <h3 className="mb-3 text-base font-semibold text-on-trust-soft">{t("How a conversation works")}</h3>
        <ol className="grid gap-4 border-t border-white/15 pt-4 md:grid-cols-3 md:gap-6">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/25 text-sm font-bold tabular-nums text-white" aria-hidden="true">{index + 1}</span>
              <div className="min-w-0">
                <p className="text-base font-semibold text-white">{t(step.title)}</p>
                <p className="text-base leading-relaxed text-on-trust-soft">{t(step.text)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
