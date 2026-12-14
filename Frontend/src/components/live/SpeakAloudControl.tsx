import type { SpeechSynthesisState } from '../../hooks/useSpeechSynthesis'
import { ReplayButton } from './LiveControls'
import { t } from '../../i18n'

// The Sign recognition card's replay: says the signer's last sentence again
// (and the page prints it on the subtitle). Stops while speaking. Reading
// aloud, its speed and language are in Live settings (LiveSettingsDialog).
export default function SpeakAloudControl({ synthesis, onReplay, canReplay }: { synthesis: SpeechSynthesisState; onReplay: () => void; canReplay: boolean }) {
  const { supported, settings, isSpeaking } = synthesis
  const missingVoice = supported && synthesis.voices.length > 0 && !synthesis.hasVoiceFor(settings.language)
  const problem = !supported
    ? t("Text-to-speech is not supported in this browser. Try Edge or Chrome.")
    : synthesis.error ?? (missingVoice ? t("No voice for this language in this browser; using the default voice.") : null)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <ReplayButton playing={isSpeaking} disabled={!supported || (!isSpeaking && !canReplay)}
          onClick={isSpeaking ? synthesis.cancel : onReplay}
          label={t("Replay the signer's last sentence")} stopLabel={t("Stop speaking")}
          text={isSpeaking ? t("Stop") : t("Replay")} />
      </div>
      {problem && <p role="status" className="w-full text-left text-sm text-amber-dark">{problem}</p>}
    </div>
  )
}
