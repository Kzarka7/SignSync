import { useNavigate } from 'react-router-dom'
import { ArrowRight, Camera, PersonStanding, Sun } from 'lucide-react'
import Button from '../shared/Button'
import { t } from '../../i18n'

// SignSync runs at a school, so there is no setting to choose. In its place:
// the three things that make recognition work, checked before starting.
const checks = [
  { icon: Camera, text: 'The camera faces the signer' },
  { icon: PersonStanding, text: 'Both shoulders and hands are in view' },
  { icon: Sun, text: 'The room is well lit' },
]

export default function QuickStartCard() {
  const navigate = useNavigate()

  return (
    <section className="relative overflow-hidden rounded-xl2 bg-gradient-to-br from-trust to-trust-deep px-5 py-5 text-white shadow-sm sm:px-7 sm:py-6" aria-labelledby="quick-start-title">
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full border border-white/10" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-28 right-20 h-48 w-48 rounded-full bg-signal/15" aria-hidden="true" />
      <div className="relative">
      <h2 id="quick-start-title" className="mb-1.5 font-display text-2xl font-bold">{t("Start a conversation")}</h2>
      <p className="max-w-xl text-base leading-relaxed text-on-trust-soft">
        {t("One session, both directions. SignSync listens and watches at the same time, so no one has to switch modes mid-sentence.")}
      </p>

      <h3 className="mb-2.5 mt-4 text-base font-semibold text-white">{t("Before you start")}</h3>
      <ul className="mb-5 grid gap-2 sm:grid-cols-3">
        {checks.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-2.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-base text-white">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15" aria-hidden="true"><Icon size={18} /></span>
            <span className="min-w-0">{t(text)}</span>
          </li>
        ))}
      </ul>

      <Button
        variant="primary"
        className="min-h-12 !rounded-xl !border-none !bg-white !px-5 !text-base !text-trust hover:!bg-white/90 focus-visible:outline-white"
        onClick={() => navigate('/setup')}
      >
        {t("Start Conversation")}
        <ArrowRight size={18} />
      </Button>
      </div>
    </section>
  )
}
