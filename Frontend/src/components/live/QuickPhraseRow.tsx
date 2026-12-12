import { useAsync } from "../../hooks/useAsync";
import { getPhrases } from "../../services/api/phrasesService";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import PhraseChip from "../shared/PhraseChip";
import type { ConversationType } from "../../types/conversation";
import { inLanguage, t } from '../../i18n'

const PREVIEW_COUNT = 3;

interface QuickPhraseRowProps {
  conversationType: ConversationType;
  // The reply language (the EN / FIL button by the reply box): the phrases are shown in it.
  language: 'en' | 'fil';
  onSelectPhrase: (text: string, language: 'en' | 'fil') => void;
}

// Ready-made replies for staff: the chosen setting's phrases plus the
// general ones (they were always the Medical set before).
export default function QuickPhraseRow({ conversationType, language, onSelectPhrase }: QuickPhraseRowProps) {
  const { data: phrases } = useAsync(() => getPhrases(), []);
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);
  const shown = (phrases ?? []).filter(p => p.category === conversationType || p.category === 'general');
  if (shown.length === 0) return null;

  // The header only opens and closes; inside, "Show all" / "Show less"
  // switches between the first few phrases and all of them, and is kept
  // when the list is closed and opened again.
  const few = shown.slice(0, PREVIEW_COUNT);
  const list = all ? shown : few;
  const more = shown.length - few.length;
  return (
    <div className="border-t border-border pt-3">
      <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open}
        className="flex min-h-9 w-full items-center gap-2 rounded-lg text-left text-base font-semibold text-ink transition-colors duration-150 hover:text-signal">
        <ChevronRight size={18} aria-hidden="true"
          className={`shrink-0 text-text-2 transition-transform duration-150 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} />
        {t("Quick phrases")}{" "}<span className="font-normal text-text-2">({shown.length})</span>
      </button>
      {open && (
        <div className="mt-1 flex flex-wrap gap-1.5">
          {list.map((p) => (
            <PhraseChip key={p.id} size="sm" text={inLanguage(language, p.text)} onClick={() => onSelectPhrase(p.text, language)} />
          ))}
          {more > 0 && (
            <button type="button" onClick={() => setAll(value => !value)} aria-expanded={all}
              className="min-h-8 rounded-md px-2 text-sm font-semibold text-signal transition-colors duration-150 hover:bg-signal-light">
              {all ? t("Show less") : t("Show all ({n})", { n: shown.length })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
