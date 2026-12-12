import Card from '../shared/Card'
import { t } from '../../i18n'

interface PhrasesUsedCardProps {
  phrases: string[]
  className?: string
}

export default function PhrasesUsedCard({ phrases, className }: PhrasesUsedCardProps) {
  // A phrase may be selected more than once during a conversation, but the
  // summary is a recap of which quick phrases were used, not a usage log.
  // Normalize whitespace/casing for the comparison while preserving the
  // original phrase text for display.
  const uniquePhrases = Array.from(
    new Map(
      phrases.map((phrase) => [phrase.trim().toLocaleLowerCase(), phrase]),
    ).values(),
  )

  return (
    <Card className={`tint-card flex min-h-0 flex-col border-border p-5 ${className ?? ''}`}>
      <h2 className="text-xl font-bold text-ink">{t("Phrases used")}</h2>
      <p className="mt-1 text-base text-text-2">{t("Quick phrases used during this session.")}</p>
      {uniquePhrases.length === 0 ? (
        <div className="custom-scrollbar mt-3 min-h-0 flex-1 overflow-y-auto">
          <p className="rounded-lg bg-sky px-3 py-3 text-base text-text-2">{t("No quick phrases were used in this session.")}</p>
        </div>
      ) : (
        // Only this list scrolls when many phrases were used; the rest of the column stays put.
        <div className="custom-scrollbar mt-3 flex min-h-0 min-w-0 flex-1 flex-wrap content-start gap-2 overflow-y-auto pr-1">
          {uniquePhrases.map((phrase) => (
            <span
              key={phrase}
              className="inline-flex min-h-10 max-w-full items-center break-words rounded-lg bg-signal-light px-3.5 py-2 text-base font-semibold text-signal-ink [overflow-wrap:anywhere]"
            >
              {t(phrase)}
            </span>
          ))}
        </div>
      )}
    </Card>
  )
}
