import { Volume2, VolumeX } from 'lucide-react'
import type { SpeechSynthesisState } from '../../hooks/useSpeechSynthesis'
import { SPEECH_LANGUAGES, SPEECH_RATES } from '../../services/speech/speechOutputSettings'
import { ReplayButton, Segmented, speedOptions } from './LiveControls'
import { t } from '../../i18n'

// Speech output in the Sign recognition card, laid out like the avatar's
// controls in Avatar and reply: "Speech speed" with replay and the speeds,
// then reading aloud on/off and the language. Every finalized message is
// read aloud (signed sentences, speech, typed replies and quick phrases).
export default function SpeakAloudControl({ synthesis, onReplay }: { synthesis: SpeechSynthesisState; onReplay?: () => void }) {
  const { supported, settings, isSpeaking, lastSpoken } = synthesis
  const missingVoice = supported && synthesis.voices.length > 0 && !synthesis.hasVoiceFor(settings.language)
  const problem = !supported
    ? t("Text-to-speech is not supported in this browser. Try Edge or Chrome.")
    : synthesis.error ?? (missingVoice ? t("No voice for this language in this browser; using the default voice.") : null)
  const aloud = settings.autoSpeak ? t("Reading messages aloud") : t("Messages not read aloud")

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-text-2">{t("Speech speed")}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <ReplayButton playing={isSpeaking} disabled={!supported || (!isSpeaking && !lastSpoken)}
            onClick={isSpeaking ? synthesis.cancel : (onReplay ?? synthesis.replay)}
            label={t("Replay last spoken message")} stopLabel={t("Stop speaking")} />
          <Segmented label={t("Speech speed")} options={speedOptions(SPEECH_RATES)} value={settings.rate}
            onChange={synthesis.setRate} disabled={!supported} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-text-2">{t("Read aloud")}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" role="switch" aria-checked={settings.autoSpeak} disabled={!supported}
            onClick={() => synthesis.setAutoSpeak(!settings.autoSpeak)}
            aria-label={aloud} title={problem ?? aloud}
            className={`icon-btn inline-flex items-center justify-center rounded-lg border transition-colors duration-150 disabled:opacity-55 ${settings.autoSpeak ? 'border-signal bg-signal-light text-signal' : 'border-border bg-surface text-text-2 enabled:hover:bg-sky'}`}>
            {settings.autoSpeak ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
          </button>
          <Segmented label={t("Spoken language")} value={settings.language} onChange={synthesis.setLanguage}
            options={SPEECH_LANGUAGES.map(language => ({ value: language.value, label: language.short,
              title: t('Speak signed messages in {language}', { language: t(language.label) }) }))} />
        </div>
      </div>
      {problem && <p role="status" className="w-full text-left text-sm text-amber-dark">{problem}</p>}
    </div>
  )
}
