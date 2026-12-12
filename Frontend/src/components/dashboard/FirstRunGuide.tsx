import { Link } from 'react-router-dom'
import { t } from '../../i18n'

// First run only (no saved sessions): what happens in a conversation, in order,
// instead of numbers that would all read zero. Start conversation stays the one
// primary action, in the card beside this one.
const steps = [
  { title: 'Set up', text: 'Pick the setting. SignSync checks the camera and microphone.' },
  { title: 'Talk', text: 'The signer signs to the camera. The hearing person speaks or types, and the avatar signs the reply.' },
  { title: 'Look back', text: 'When you end the conversation, its transcript is saved in History.' },
]

export default function FirstRunGuide() {
  return (
    <section className="rounded-xl2 border border-border bg-white p-5 shadow-sm" aria-labelledby="first-run-title">
      <h2 id="first-run-title" className="text-xl font-bold text-ink">{t("How a conversation works")}</h2>
      <ol className="mt-4 space-y-4">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky text-base font-bold text-ink tabular-nums" aria-hidden="true">{index + 1}</span>
            <div className="min-w-0">
              <p className="text-base font-semibold text-ink">{t(step.title)}</p>
              <p className="text-base leading-relaxed text-text-2">{t(step.text)}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-base text-text-2">
        {t("New to the signs?")}{' '}
        <Link to="/learn" className="font-semibold text-signal underline underline-offset-4 hover:text-signal-hover">{t("Open Learn signs")}</Link>
      </p>
    </section>
  )
}
