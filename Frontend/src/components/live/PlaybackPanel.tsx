import { Play, Square, Volume2, VolumeX } from "lucide-react";
import Card from "../shared/Card";
import Button from "../shared/Button";
import type { SpeechSynthesisState } from "../../hooks/useSpeechSynthesis";
import { SPEECH_LANGUAGES } from "../../services/speech/speechOutputSettings";
import { t } from '../../i18n'

interface PlaybackPanelProps {
  synthesis: SpeechSynthesisState;
}

function formatSeconds(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// Sign -> speech output: what SignSync last said aloud for the signer, with
// replay/stop, the output language, and auto-speak on/off.
export default function PlaybackPanel({ synthesis }: PlaybackPanelProps) {
  const { supported, settings, isSpeaking, current, lastSpoken, progress, elapsedMs, error } = synthesis;
  const shown = current ?? lastSpoken;
  const missingVoice = supported && synthesis.voices.length > 0 && !synthesis.hasVoiceFor(settings.language);
  const languageLabel = SPEECH_LANGUAGES.find((l) => l.value === settings.language)?.label;

  return (
    <Card>
      <div className="flex items-center gap-2 mb-2.5">
        <h3 className="text-base uppercase tracking-wide text-text-2 font-semibold">{t("Playback")}</h3>
        <div className="ml-auto flex gap-1" role="group" aria-label={t("Spoken language")}>
          {SPEECH_LANGUAGES.map((language) => (
            <button
              key={language.value}
              type="button"
              aria-pressed={settings.language === language.value}
              title={t('Speak signed messages in {language}', { language: t(language.label) })}
              onClick={() => synthesis.setLanguage(language.value)}
              className={`px-1.5 py-0.5 rounded-md text-xs font-semibold border ${
                settings.language === language.value ? "bg-signal text-white border-signal" : "bg-white text-text-2 border-border"
              }`}
            >
              {language.short}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={settings.autoSpeak}
            title={settings.autoSpeak ? t("Auto-speak on: signed messages are read aloud") : t("Auto-speak off")}
            aria-label={t("Auto-speak signed messages")}
            onClick={() => synthesis.setAutoSpeak(!settings.autoSpeak)}
            className={`w-6 h-6 rounded-md flex items-center justify-center border ${
              settings.autoSpeak ? "bg-signal-light text-signal border-signal" : "bg-white text-text-2 border-border"
            }`}
          >
            {settings.autoSpeak ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
        </div>
      </div>

      <p className={`text-base mb-2 min-h-5 break-words ${shown ? "text-ink font-medium" : "text-text-2"}`} aria-live="polite">
        {shown ? shown.text : settings.autoSpeak ? t("Signed messages will be spoken here.") : t("Auto-speak is off.")}
      </p>

      <div className="flex items-center gap-2">
        <Button
          size="md"
          type="button"
          disabled={!supported || (!isSpeaking && !lastSpoken)}
          aria-label={isSpeaking ? t("Stop speaking") : t("Replay last spoken message")}
          title={isSpeaking ? t("Stop speaking") : t("Replay last spoken message")}
          onClick={isSpeaking ? synthesis.cancel : synthesis.replay}
          className="flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isSpeaking ? <Square size={16} /> : <Play size={16} />}
        </Button>
        <div className="flex-1 h-1 bg-muted rounded overflow-hidden" role="progressbar"
          aria-label={t("Speech progress")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((shown ? progress : 0) * 100)}>
          <span className="block h-full bg-signal rounded transition-[width] duration-200" style={{ width: `${(shown ? progress : 0) * 100}%` }} />
        </div>
        <span className="font-mono text-sm text-text-2 tabular-nums">{formatSeconds(shown ? elapsedMs : 0)}</span>
      </div>

      {(!supported || missingVoice || error) && (
        <p role="alert" className="mt-2 text-xs text-amber-dark">
          {!supported
            ? t("Text-to-speech is not supported in this browser. Try Edge or Chrome.")
            : error ?? t('No {language} voice in this browser; using the default voice. Edge includes Filipino voices.', { language: t(languageLabel ?? '') })}
        </p>
      )}
    </Card>
  );
}
