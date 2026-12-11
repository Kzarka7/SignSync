import { useAsync } from "../../hooks/useAsync";
import { getPhrases } from "../../services/api/phrasesService";
import { ChevronRight } from "lucide-react";
import PhraseChip from "../shared/PhraseChip";
import type { ConversationType } from "../../types/conversation";
import { t } from '../../i18n'

interface QuickPhraseRowProps {
  conversationType: ConversationType;
  onSelectPhrase: (text: string) => void;
}

// Ready-made replies for staff: the chosen setting's phrases plus the
// general ones (they were always the Medical set before).
export default function QuickPhraseRow({ conversationType, onSelectPhrase }: QuickPhraseRowProps) {
  const { data: phrases } = useAsync(() => getPhrases(), []);
  const shown = (phrases ?? []).filter(p => p.category === conversationType || p.category === 'general');
  if (shown.length === 0) return null;

  // Folded on short screens so the conversation keeps its height; the
  // summary line stays visible, with the count, so it is easy to find.
  return (
    <details className="group" open={typeof window !== 'undefined' && window.innerHeight >= 900}>
      <summary className="flex min-h-10 list-none items-center gap-2 rounded-lg text-base font-semibold text-ink [&::-webkit-details-marker]:hidden">
        <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-text-2 transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
        {t("Quick phrases")}{" "}<span className="font-normal text-text-2">({shown.length})</span>
      </summary>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {shown.map((p) => (
          <PhraseChip key={p.id} size="sm" text={p.text} onClick={() => onSelectPhrase(p.text)} />
        ))}
      </div>
    </details>
  );
}
