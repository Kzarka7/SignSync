import { Link } from 'react-router-dom'
import { ArrowRight, CircleHelp, MessagesSquare, ShieldCheck, type LucideIcon } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import { t } from '../i18n'

// Read page: one column, each answer starts with the short answer.
// Only facts the app itself shows elsewhere (Setup, Live, Settings, Privacy).
interface Question { q: string; a: string; more?: string; link?: { to: string; label: string } }
const groups: { title: string; icon: LucideIcon; questions: Question[] }[] = [
  {
    title: 'Using SignSync',
    icon: MessagesSquare,
    questions: [
      { q: 'How do I start a conversation?',
        a: 'Press Start conversation on the Dashboard.',
        more: 'Session setup checks the camera and microphone, then opens the conversation.',
        link: { to: '/setup', label: 'Go to Session setup' } },
      { q: 'Where should the signer stand?',
        a: 'Facing the camera, with both shoulders in view.',
        more: 'Good, even light helps. SignSync warns you when the hands are out of view or the room is too dark.' },
      { q: 'How does the hearing person reply?',
        a: 'By speaking or typing.',
        more: 'The reply appears as text and the avatar signs it. Quick phrases send common replies with one press.' },
      { q: 'What if a sign is recognized wrongly?',
        a: 'Use the pencil button on that sign and pick the right one.',
        more: 'The correction is saved and helps the team improve recognition.' },
      { q: 'Which signs does SignSync know?',
        a: 'Everyday Filipino Sign Language signs, the alphabet for fingerspelling, and pronouns.',
        more: 'Learn signs lists every one, with its meaning, and lets you practise it with the camera.',
        link: { to: '/learn', label: 'Open Learn signs' } },
      { q: 'Where are past conversations?',
        a: 'In History.',
        more: 'Open a session to read the transcript or export it.',
        link: { to: '/history', label: 'Open History' } },
    ],
  },
  {
    title: 'Privacy and settings',
    icon: ShieldCheck,
    questions: [
      { q: 'Is the camera video recorded?',
        a: 'No. Camera video is never recorded or uploaded.',
        more: 'Only hand and body points are sent to the SignSync server on this PC, and they are not saved. Microphone audio is not saved either.',
        link: { to: '/privacy', label: 'Read Privacy and your data' } },
      { q: 'Can I delete what SignSync keeps?',
        a: 'Yes, from Privacy and your data.',
        more: 'You can download a copy first, then delete the conversation history and corrections.' },
      { q: 'The text is hard to read. What can I change?',
        a: 'Turn on Large text or High contrast in Settings.',
        more: 'The interface can also be switched to Filipino there.',
        link: { to: '/settings', label: 'Open Settings' } },
      { q: 'The avatar is slow. What can I do?',
        a: 'Turn off 3D avatar in Settings.',
        more: 'SignSync then shows sign cards instead, which works on slower computers.' },
    ],
  },
]

export default function FAQPage() {
  return (
    <Page width="narrow">
      <PageHeader title={t("FAQ")} description={t("Short answers to common questions about using SignSync.")} />
      <div className="space-y-4">
        {groups.map(group => (
          <section key={group.title} aria-labelledby={`faq-${group.title}`} className="overflow-hidden rounded-xl2 border border-border bg-white">
            {/* A tinted header band with the group's icon, then the questions. */}
            <div className="flex items-center gap-3 border-b border-border bg-gradient-to-r from-trust/10 to-signal-light/60 px-5 py-3.5 sm:px-6">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-trust text-white" aria-hidden="true"><group.icon size={20} /></span>
              <h2 id={`faq-${group.title}`} className="text-xl font-bold text-ink">{t(group.title)}</h2>
              <span className="ml-auto rounded-md bg-white/80 px-2 py-0.5 text-sm font-semibold text-trust tabular-nums">{group.questions.length}</span>
            </div>
            <dl className="divide-y divide-border px-5 sm:px-6">
              {group.questions.map(item => (
                <div key={item.q} className="py-4 [&>*]:max-w-[72ch]">
                  <dt className="flex gap-3 text-lg font-semibold text-ink">
                    <CircleHelp size={20} aria-hidden="true" className="mt-1 shrink-0 text-trust" />{t(item.q)}
                  </dt>
                  <dd className="mt-1 pl-8 text-base leading-relaxed text-text-2">
                    <span className="font-medium text-ink">{t(item.a)}</span>
                    {item.more && <>{' '}{t(item.more)}</>}
                    {item.link && (
                      <Link to={item.link.to} className="mt-2.5 flex w-fit items-center gap-1.5 rounded-lg bg-signal-light px-3 py-1.5 font-semibold text-signal transition-colors duration-150 hover:bg-signal-light-hover">
                        {t(item.link.label)}<ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Page>
  )
}
