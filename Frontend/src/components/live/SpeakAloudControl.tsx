import { Play, Square, Volume2, VolumeX } from 'lucide-react'
import type { SpeechSynthesisState } from '../../hooks/useSpeechSynthesis'
import { SPEECH_LANGUAGES } from '../../services/speech/speechOutputSettings'
import { t } from '../../i18n'

const chip = 'inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold transition-colors duration-150 disabled:opacity-55'

// Sign -> speech output in one compact row in the conversation header
// (finding L10): read signed messages aloud on/off, its language, and
// replay/stop of the last thing said.
export default function SpeakAloudControl({ synthesis }: { synthesis: SpeechSynthesisState }) {
  const { supported, settings, isSpeaking, lastSpoken } = synthesis
  const missingVoice = supported && synthesis.voices.length > 0 && !synthesis.hasVoiceFor(settings.language)
  const problem = !supported
    ? t("Text-to-speech is not supported in this browser. Try Edge or Chrome.")
    : synthesis.error ?? (missingVoice ? t("No voice for this language in this browser; using the default voice.") : null)

  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {/* Replay / stop first, then the speak-aloud switch and its language. */}
      <button
        type="button"
        disabled={!supported || (!isSpeaking && !lastSpoken)}
        onClick={isSpeaking ? synthesis.cancel : synthesis.replay}
        aria-label={isSpeaking ? t("Stop speaking") : t("Replay last spoken message")}
        title={isSpeaking ? t("Stop speaking") : t("Replay last spoken message")}
        className={`${chip} icon-btn border-border bg-surface px-0 text-text-2 enabled:hover:bg-sky`}
      >
        {isSpeaking ? <Square aria-hidden="true" /> : <Play aria-hidden="true" />}
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={settings.autoSpeak}
        disabled={!supported}
        onClick={() => synthesis.setAutoSpeak(!settings.autoSpeak)}
        aria-label={settings.autoSpeak ? t("Speaking signs aloud") : t("Signs not spoken")}
        title={problem ?? (settings.autoSpeak ? t("Speaking signs aloud") : t("Signs not spoken"))}
        className={`${chip} icon-btn ${settings.autoSpeak ? 'border-signal bg-signal-light text-signal' : 'border-border bg-surface text-text-2 enabled:hover:bg-sky'}`}
      >
        {settings.autoSpeak ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
      </button>
      <div className="flex" role="group" aria-label={t("Spoken language")}>
        {SPEECH_LANGUAGES.map((language, index) => (
          <button
            key={language.value}
            type="button"
            aria-pressed={settings.language === language.value}
            title={t('Speak signed messages in {language}', { language: t(language.label) })}
            onClick={() => synthesis.setLanguage(language.value)}
            className={`${chip} ${index === 0 ? 'rounded-r-none' : '-ml-px rounded-l-none'} ${settings.language === language.value ? 'relative border-signal bg-signal-light text-signal' : 'border-border bg-surface text-text-2 hover:bg-sky'}`}
          >
            {language.short}
          </button>
        ))}
      </div>
      {problem && <p role="status" className="w-full text-right text-sm text-amber-dark">{problem}</p>}
    </div>
  )
}
