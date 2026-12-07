import { useMemo, useState } from 'react'
import { useAsync } from '../../hooks/useAsync'
import { getPhrases } from '../../services/api/phrasesService'
import { getSessions } from '../../services/sessionHistoryStorage'
import { rankPhrasesByUse } from '../../services/phraseUsage'
import Card from '../shared/Card'
import PhraseChip from '../shared/PhraseChip'

const SHOWN_PHRASES = 9

export default function FrequentPhrases() {
  const { data: phrases } = useAsync(() => getPhrases(), [])
  // Real usage from saved sessions - read once per dashboard visit, like
  // the Recent Sessions panel.
  const [sessions] = useState(() => getSessions())
  const ranked = useMemo(() => rankPhrasesByUse(phrases ?? [], sessions).slice(0, SHOWN_PHRASES), [phrases, sessions])
  const anyUsed = ranked.some((p) => p.uses > 0)

  return (
    <Card className="flex flex-col border-border p-4 shadow-sm sm:p-5">
      <h2 className="mb-1 text-xl font-bold text-ink">{anyUsed ? 'Frequently used phrases' : 'Quick phrases'}</h2>
      <p className="mb-4 text-base leading-relaxed text-text-2">
        {anyUsed
          ? 'Ranked by how often you used them in past conversations.'
          : 'Ready to use in your next conversation. Your most used phrases will rise to the top.'}
      </p>
      <div className="flex flex-wrap gap-2" aria-label={anyUsed ? 'Frequently used phrases' : 'Quick phrases'}>
        {ranked.map((p) => (
          <PhraseChip key={p.id} text={p.uses > 0 ? `${p.text} · ${p.uses}×` : p.text} />
        ))}
      </div>
    </Card>
  )
}
