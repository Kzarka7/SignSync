import { useAsync } from "../../hooks/useAsync";
import { getPhrases } from "../../services/api/phrasesService";
import Card from "../shared/Card";
import PhraseChip from "../shared/PhraseChip";
import { t } from '../../i18n'

interface QuickPhraseRowProps {
  onSelectPhrase: (text: string) => void;
}

export default function QuickPhraseRow({ onSelectPhrase }: QuickPhraseRowProps) {
  const { data: phrases } = useAsync(() => getPhrases("medical"), []);

  return (
    <Card className="flex flex-col gap-2 px-5 py-2.5">
      <span className="text-base font-semibold text-text-2 uppercase tracking-wide">
        {t("Common Phrases")}
      </span>
      <div className="flex gap-2 overflow-x-auto">
        {phrases?.map((p) => (
          <PhraseChip key={p.id} text={p.text} onClick={() => onSelectPhrase(p.text)} />
        ))}
      </div>
    </Card>
  );
}
