import { FormEvent, useEffect, useRef, useState } from 'react'
import { Mic, Send, Square } from 'lucide-react'
import Button from '../shared/Button'
import type { useSpeechRecognition } from '../../hooks/useSpeechRecognition'
import { SPEECH_LANGUAGES } from '../../services/speech/speechOutputSettings'
import { t } from '../../i18n'

interface ReplyComposerProps {
  speech: ReturnType<typeof useSpeechRecognition>
  // typed: true when staff wrote the reply instead of speaking it.
  onSubmit: (text: string, confidence: number | null, typed: boolean) => void
}

// The hearing person's reply, at the bottom of the conversation (finding L6).
// Speak with the microphone or type; what was heard lands in the field so it
// can be checked or fixed before Send. Enter sends.
export default function ReplyComposer({ speech, onSubmit }: ReplyComposerProps) {
  const { isListening, isPaused, transcript, confidence, start, stop, reset, inputLanguage, setInputLanguage } = speech
  const [text, setText] = useState('')
  const heard = useRef('')
  const micLanguage = SPEECH_LANGUAGES.find(l => l.value === inputLanguage) ?? SPEECH_LANGUAGES[0]
  const otherLanguage = SPEECH_LANGUAGES.find(l => l.value !== inputLanguage) ?? SPEECH_LANGUAGES[0]

  // While the microphone listens, the field shows what it hears.
  useEffect(() => {
    if (isListening && transcript) {
      heard.current = transcript
      setText(transcript)
    }
  }, [isListening, transcript])

  function toggleMic() {
    if (isListening) stop()
    else {
      reset()
      start()
    }
  }

  function submit(event?: FormEvent) {
    event?.preventDefault()
    const value = text.trim()
    if (!value) return
    // Only an unedited transcript keeps the speech score; edited or typed
    // text never claims a recognition confidence it didn't get.
    const spoken = value === heard.current.trim()
    if (isListening) stop()
    reset()
    heard.current = ''
    setText('')
    onSubmit(value, spoken ? confidence : null, !spoken)
  }

  // Mic errors are shown with the other warnings at the stage's top left.
  const status = (isListening ? (isPaused ? t("Paused while SignSync speaks…") : t("Listening… press the microphone again to stop.")) : null)

  return (
    <form onSubmit={submit} className="border-t border-border pt-3" aria-label={t("Reply")}>
      <label htmlFor="live-reply" className="mb-1.5 block text-base font-semibold text-ink">{t("Reply to the signer")}</label>
      {/* The text box gets the full width; its controls sit on one row under it,
          Send at the right, so Send never ends up alone on a wrapped line. */}
      <input
        id="live-reply"
        value={text}
        onChange={event => setText(event.target.value)}
        placeholder={t("Type a reply")}
        autoComplete="off"
        className="min-h-11 w-full min-w-0 rounded-lg border border-border bg-surface px-3 text-base text-ink placeholder:text-text-2 focus-visible:outline-offset-2 focus-visible:[outline-width:3px]"
      />
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setInputLanguage(otherLanguage.value)}
          disabled={isListening}
          aria-label={t("Microphone language: {language}", { language: t(micLanguage.label) })}
          title={isListening
            ? t("Stop the microphone to change its language")
            : t("Microphone listens in {language}. Switch to {other}.", { language: t(micLanguage.label), other: t(otherLanguage.label) })}
          className="flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-surface px-2 text-sm font-semibold text-text-2 transition-colors duration-150 enabled:hover:bg-sky disabled:opacity-55">
          {micLanguage.short}
        </button>
        <Button
          variant={isListening ? 'danger-solid' : 'default'}
          onClick={toggleMic}
          aria-pressed={isListening}
          aria-label={isListening ? t("Stop microphone") : t("Start microphone")}
          title={isListening ? t("Stop microphone") : t("Start microphone")}
          className="icon-btn shrink-0"
        >
          {isListening ? <Square size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
        </Button>
        <Button type="submit" variant="primary" disabled={!text.trim()} className="icon-btn ml-auto shrink-0"
          aria-label={t("Send")} title={t("Send")}>
          <Send aria-hidden="true" />
        </Button>
      </div>
      {/* The red mic button already shows listening; the words are for screen readers only. */}
      <p className="sr-only" role="status" aria-live="polite">{status}</p>
    </form>
  )
}
