import { Link } from 'react-router-dom'
import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import { t } from '../i18n'

// Read page: one column, each answer starts with the short answer.
// Only facts the app itself shows elsewhere (Setup, Live, Settings, Privacy).
interface Question { q: string; a: string; more?: string; link?: { to: string; label: string } }
const groups: { title: string; questions: Question[] }[] = [
  {
    title: 'Using SignSync',
    questions: [
      { q: 'How do I start a conversation?',
        a: 'Press Start conversation on the Dashboard.',
        more: 'Session setup asks for the setting, checks the camera and microphone, then opens the conversation.',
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
        more: 'Open a session to read the transcript, print it or export it.',
        link: { to: '/history', label: 'Open History' } },
    ],
  },
  {
    title: 'Privacy and settings',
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
          <section key={group.title} aria-labelledby={`faq-${group.title}`} className="rounded-xl2 border border-border bg-white px-5 py-2 sm:px-6">
            <h2 id={`faq-${group.title}`} className="pb-1 pt-4 text-xl font-bold text-ink">{t(group.title)}</h2>
            <dl className="divide-y divide-border">
              {group.questions.map(item => (
                <div key={item.q} className="max-w-[68ch] py-4">
                  <dt className="text-lg font-semibold text-ink">{t(item.q)}</dt>
                  <dd className="mt-1 text-base leading-relaxed text-text-2">
                    <span className="font-medium text-ink">{t(item.a)}</span>
                    {item.more && <>{' '}{t(item.more)}</>}
                    {item.link && (
                      <Link to={item.link.to} className="mt-2 block w-fit font-semibold text-signal underline underline-offset-4 hover:text-signal-hover">
                        {t(item.link.label)}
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
