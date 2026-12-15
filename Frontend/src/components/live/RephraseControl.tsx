import { useEffect, useId, useState } from 'react'
import { Replace } from 'lucide-react'
import type { ConversationMessage } from '../../types/message'
import { otherMeanings } from '../../services/signCorrections'
import Button from '../shared/Button'
import { t } from '../../i18n'

// Sign recognition card, right of Replay (owner 2026-12-15): the other meanings the signer's last sentence allows
// (sentenceMeanings: the tense, when no time sign was signed). Picking one replaces the sentence everywhere it shows.
// Disabled when the sentence has no other reading. The list opens under the row; Escape or a pick closes it.
export default function RephraseControl({ message, onChoose }: {
  message?: ConversationMessage
  onChoose: (meaning: { en: string; spoken?: string }) => void
}) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  const meanings = message ? otherMeanings(message) : []
  // A new sentence closes the list.
  useEffect(() => { setOpen(false) }, [message?.id])
  const none = meanings.length === 0
  const name = none ? t("No other meaning for this sentence") : t("Other meanings of the signer's last sentence")
  return (
    <>
      <button type="button" onClick={() => setOpen(value => !value)} disabled={none} aria-expanded={open && !none} aria-controls={listId}
        aria-label={name} title={name}
        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-text-2 transition-colors duration-150 enabled:hover:bg-sky disabled:opacity-55 aria-expanded:bg-sky aria-expanded:text-ink">
        <Replace aria-hidden="true" />
        {t("Rephrase")}
      </button>
      {open && !none && (
        <div id={listId} role="group" aria-label={t("Other meanings")} className="w-full rounded-lg border border-border bg-surface p-2"
          onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false) } }}>
          <p className="px-1 pb-1.5 text-sm font-semibold text-ink">{t("Other meanings")}</p>
          <div className="flex flex-col gap-1.5">
            {meanings.map(meaning => (
              <Button key={meaning.en} type="button" className="min-h-11 w-full justify-start text-left text-base"
                onClick={() => { onChoose(meaning); setOpen(false) }}>
                {meaning.spoken ?? meaning.en}
              </Button>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
