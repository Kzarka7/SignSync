import { Info, HandMetal, PlayCircle, AlertTriangle, BookOpen, ShieldCheck } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import FAQCard from '../components/faq/FAQCard'
import { t } from '../i18n'

const resources = [
  { icon: Info, title: 'How to use SignSync', description: 'A short walkthrough of starting a session, camera positioning, and reading the timeline.' },
  { icon: ShieldCheck, title: 'How we handle your privacy', description: 'Camera video is never recorded or uploaded: only hand and body points go to the SignSync server on this PC, and they are not saved. Speech to text uses your browser\u2019s service (Google for Chrome, Microsoft for Edge). Settings → Privacy and your data shows what is kept and lets you delete it.' },
  { icon: HandMetal, title: 'Common FSL phrases', description: 'Browse everyday signs by category, with example clips for each one.' },
  { icon: PlayCircle, title: 'Tutorial videos', description: 'Short recordings covering setup, calibration, and troubleshooting.' },
  { icon: AlertTriangle, title: 'Emergency phrases', description: 'Pre-translated urgent phrases for quick access during a crisis.' },
  { icon: BookOpen, title: 'Contact support', description: 'Reach the project team for feedback or an accessibility request.' },
]

export default function FAQPage() {
  return (
    <div className="mx-auto max-w-[1440px] px-3 py-4 sm:px-5 sm:py-6 lg:px-7">
      <PageHeader title={t("FAQ")} description={t("Learn the system, browse common phrases, and find help when you need it.")} />
      <section aria-labelledby="help-topics-title" className="rounded-xl2 border border-border bg-white p-4 shadow-sm sm:p-4">
        <div className="mb-4 flex flex-col gap-1 border-b border-border pb-4 sm:flex-row sm:items-baseline sm:justify-between">
          <div>
            <h2 id="help-topics-title" className="text-xl font-bold text-ink">{t("Help topics")}</h2>
            <p className="mt-1 text-base text-text-2">{t("Clear guidance for using SignSync confidently.")}</p>
          </div>
          <span className="text-sm font-semibold text-text-2">{t('{n} guides', { n: resources.length })}</span>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {resources.map((r) => (
            <FAQCard key={r.title} {...r} title={t(r.title)} description={t(r.description)} />
          ))}
        </div>
      </section>
    </div>
  )
}
