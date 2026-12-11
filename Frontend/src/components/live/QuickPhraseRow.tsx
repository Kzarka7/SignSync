import { useAsync } from "../../hooks/useAsync";
import { getPhrases } from "../../services/api/phrasesService";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import PhraseChip from "../shared/PhraseChip";
import type { ConversationType } from "../../types/conversation";
import { t } from '../../i18n'

const PREVIEW_COUNT = 3;
type View = 'closed' | 'few' | 'all';

interface QuickPhraseRowProps {
  conversationType: ConversationType;
  onSelectPhrase: (text: string) => void;
}

// Ready-made replies for staff: the chosen setting's phrases plus the
// general ones (they were always the Medical set before).
export default function QuickPhraseRow({ conversationType, onSelectPhrase }: QuickPhraseRowProps) {
  const { data: phrases } = useAsync(() => getPhrases(), []);
  const [view, setView] = useState<View>('few');
  const shown = (phrases ?? []).filter(p => p.category === conversationType || p.category === 'general');
  if (shown.length === 0) return null;

  // Three steps from the header: closed, a few phrases, then all of them.
  // Starts on "a few" so the most-used replies are one click away without
  // taking the panel's height.
  const few = shown.slice(0, PREVIEW_COUNT);
  const list = view === 'all' ? shown : few;
  const more = shown.length - few.length;
  const next: Record<View, View> = { closed: 'few', few: more > 0 ? 'all' : 'closed', all: 'closed' };
  return (
    <div>
      <button type="button" onClick={() => setView(next[view])} aria-expanded={view !== 'closed'}
        className="flex min-h-9 w-full items-center gap-2 rounded-lg text-left text-base font-semibold text-ink transition-colors duration-150 hover:text-signal">
        <ChevronRight size={18} aria-hidden="true"
          className={`shrink-0 text-text-2 transition-transform duration-150 motion-reduce:transition-none ${view === 'closed' ? '' : 'rotate-90'}`} />
        {t("Quick phrases")}{" "}<span className="font-normal text-text-2">({shown.length})</span>
      </button>
      {view !== 'closed' && (
        <div className="mt-1 flex flex-wrap gap-1.5">
          {list.map((p) => (
            <PhraseChip key={p.id} size="sm" text={p.text} onClick={() => onSelectPhrase(p.text)} />
          ))}
          {more > 0 && (
            <button type="button" onClick={() => setView(view === 'all' ? 'few' : 'all')}
              className="min-h-8 rounded-md px-2 text-sm font-semibold text-signal transition-colors duration-150 hover:bg-signal-light">
              {view === 'all' ? t("Show fewer") : t("Show all ({n})", { n: shown.length })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
