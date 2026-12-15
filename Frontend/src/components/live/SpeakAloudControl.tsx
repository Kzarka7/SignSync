import type { ReactNode } from 'react'
import type { SpeechSynthesisState } from '../../hooks/useSpeechSynthesis'
import { ReplayButton } from './LiveControls'
import { t } from '../../i18n'

// The Sign recognition card's replay: says the signer's last sentence again
// (and the page prints it on the subtitle). Shows Stop while it plays and is
// disabled while Avatar and reply's replay plays (LiveControls.replayStates).
// Reading aloud, its speed and language are in Live settings.
export default function SpeakAloudControl({ synthesis, onReplay, onStop, canReplay, playing = false, locked = false, beside }: {
  synthesis: SpeechSynthesisState; onReplay: () => void; onStop: () => void; canReplay: boolean; playing?: boolean; locked?: boolean
  // Controls right of Replay in the same row (Rephrase).
  beside?: ReactNode
}) {
  const { supported, settings } = synthesis
  const missingVoice = supported && synthesis.voices.length > 0 && !synthesis.hasVoiceFor(settings.language)
  const problem = !supported
    ? t("Text-to-speech is not supported in this browser. Try Edge or Chrome.")
    : synthesis.error ?? (missingVoice ? t("No voice for this language in this browser; using the default voice.") : null)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <ReplayButton playing={playing} disabled={!supported || locked || (!playing && !canReplay)}
          onClick={playing ? onStop : onReplay}
          label={t("Replay the signer's last sentence")} stopLabel={t("Stop speaking")}
          text={playing ? t("Stop") : t("Replay")} />
        {beside}
      </div>
      {problem && <p role="status" className="w-full text-left text-sm text-amber-dark">{problem}</p>}
    </div>
  )
}
