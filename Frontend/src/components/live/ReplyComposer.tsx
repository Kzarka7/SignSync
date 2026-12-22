import { FormEvent, useEffect, useRef, useState } from 'react'
import { Mic, Send, Square } from 'lucide-react'
import Button from '../shared/Button'
import type { useSpeechRecognition } from '../../hooks/useSpeechRecognition'
import { t } from '../../i18n'
import ReadingDots from './ReadingDots'
import { getSpeechOutputSettings, subscribeSpeechOutputSettings } from '../../services/speech/speechOutputSettings'
import { useVoiceActivity } from '../../hooks/useVoiceActivity'
import { autoSendWait } from '../../services/speech/voiceActivity'

// How often auto-send checks whether the person has stopped talking.
const AUTO_SEND_CHECK_MS = 100

interface ReplyComposerProps {
  speech: ReturnType<typeof useSpeechRecognition>
  // typed: true when staff wrote the reply instead of speaking it.
  onSubmit: (text: string, confidence: number | null, typed: boolean) => void
}

// The hearing person's reply, at the bottom of the conversation (finding L6).
// Speak with the microphone or type; what was heard lands in the field so it
// can be checked or fixed before Send. Enter sends.
export default function ReplyComposer({ speech, onSubmit }: ReplyComposerProps) {
  // Plan F2: a mic paused by a failure is still on for staff (micOn): its button stops the retries, and the words
  // heard so far stay in the box.
  const { isListening, micOn, isPaused, isFinishing, transcript, confidence, start, stop, finish, reset, retrying } = speech
  // The mic is known to work. A retry is not, until it hears something or raises no error for a while: the text box
  // stays meanwhile, so each try does not take it from someone typing, and auto-send waits.
  const listening = isListening && !retrying
  const [text, setText] = useState('')
  const heard = useRef('')
  const [autoSendMs, setAutoSendMs] = useState(() => getSpeechOutputSettings().autoSendMs)
  useEffect(() => subscribeSpeechOutputSettings(settings => setAutoSendMs(settings.autoSendMs)), [])

  // Auto-send (owner 2026-12-17): once the person has stopped talking for autoSendMs, the words are sent exactly as
  // Send would send them, and the microphone turns off (keeping it on re-sent the same words in a loop). Not while
  // SignSync speaks (the mic is paused then). Plan E3: "stopped talking" is the later of the last new words and the
  // last voice the mic level showed (useVoiceActivity), so a slow phrase the engine has not written yet is not cut.
  const voice = useVoiceActivity(listening && autoSendMs > 0)
  const lastTextAt = useRef(0)
  // New words, the mic resuming after SignSync spoke (its own voice is not the person's), or the mic coming back from
  // a failure (the person may be mid-sentence) restart the countdown.
  useEffect(() => { lastTextAt.current = performance.now() }, [transcript, isPaused, listening])
  const latest = useRef({ confidence, onSubmit, finish, reset })
  latest.current = { confidence, onSubmit, finish, reset }
  useEffect(() => {
    const value = transcript.trim()
    if (!listening || isPaused || !autoSendMs || !value) return
    let sent = false
    const timer = setInterval(() => {
      if (sent || autoSendWait({ now: performance.now(), lastTextAt: lastTextAt.current, lastVoiceAt: voice.lastVoiceAt(),
        delayMs: autoSendMs }) > 0) return
      sent = true
      clearInterval(timer)
      const { confidence: score, onSubmit: send, finish: finishMic, reset: clear } = latest.current
      // Whisper's final pass adds the last words and re-reads the whole reply more carefully.
      void finishMic().then(final => {
        clear()
        heard.current = ''
        setText('')
        send(final?.text.trim() || value, final ? final.confidence : score, false)
      })
    }, AUTO_SEND_CHECK_MS)
    return () => clearInterval(timer)
  }, [listening, isPaused, transcript, autoSendMs, voice])

  // While the microphone listens, the field shows what it hears.
  useEffect(() => {
    if (listening && transcript) {
      heard.current = transcript
      setText(transcript)
    }
  }, [listening, transcript])

  // Typing while the mic is paused by a failure: staff chose to type this reply, so the retries stop.
  function edit(value: string) {
    if (retrying) stop()
    setText(value)
  }

  function toggleMic() {
    if (isListening) void finish().then(final => { if (final) { heard.current = final.text; setText(final.text) } })
    else if (retrying) stop()
    else {
      reset()
      start()
    }
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    const value = text.trim()
    if (!value || isFinishing) return
    // Only an unedited transcript keeps the speech score; edited or typed
    // text never claims a recognition confidence it didn't get.
    const spoken = value === heard.current.trim()
    // Sending while the mic listens: let Whisper's final pass finish the words first.
    const final = isListening && spoken ? await finish() : (micOn ? (stop(), null) : null)
    reset()
    heard.current = ''
    setText('')
    onSubmit(final?.text.trim() || value, spoken ? (final ? final.confidence : confidence) : null, !spoken)
  }

  // Mic errors are shown with the other warnings at the stage's top left.
  const status = isFinishing ? t('Finishing the last words…') : retrying ? t("Microphone paused. It tries again by itself.") : (isListening ? (isPaused ? t("Paused while SignSync speaks…") : t("Listening… press the microphone again to stop.")) : null)

  return (
    <form onSubmit={submit} className="border-t border-border pt-3" aria-label={t("Reply")}>
      <label htmlFor="live-reply" className="mb-1.5 block text-base font-semibold text-ink">{t("Reply to the signer")}</label>
      {/* While the microphone is on, the text box gives way to a large box that shows
          what is heard, the same size and type as the Sign recognition sentence (owner
          2026-12-17), without a confidence bar. Stopping brings the text box back with
          the words in it, to check or fix before Send. */}
      {listening ? (
        <div className="heard-in tint-card rounded-lg px-3 py-2.5" data-heard>
          <p className={`flex min-h-11 items-center font-display font-extrabold leading-tight [overflow-wrap:anywhere] ${text ? 'text-2xl text-ink lg:text-3xl' : 'gap-2 text-base font-normal text-text-2'}`}>
            {text ? <span className="line-clamp-3">{text}</span>
              : <>{isPaused ? t("Paused while SignSync speaks…") : t("Listening…")}{!isPaused && <ReadingDots />}</>}
          </p>
          {text && autoSendMs > 0 && !isPaused && (
            <p className="mt-1 text-sm text-text-2">{t("Sends after a {seconds} s pause", { seconds: String(autoSendMs / 1000) })}</p>
          )}
        </div>
      ) : (
        <input
          id="live-reply"
          value={text}
          onChange={event => edit(event.target.value)}
          placeholder={t("Type a reply")}
          autoComplete="off"
          className="min-h-11 w-full min-w-0 rounded-lg border border-border bg-surface px-3 text-base text-ink placeholder:text-text-2 focus-visible:outline-offset-2 focus-visible:[outline-width:3px]"
        />
      )}
      <div className="mt-2 flex items-center gap-2">
        <Button
          variant={micOn ? 'danger-solid' : 'default'}
          onClick={toggleMic}
          aria-pressed={micOn}
          aria-label={micOn ? t("Stop microphone") : t("Start microphone")}
          title={micOn ? t("Stop microphone") : t("Start microphone")}
          className="icon-btn shrink-0"
        >
          {micOn ? <Square size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
        </Button>
        <Button type="submit" variant="primary" disabled={!text.trim()} className="icon-btn shrink-0"
          aria-label={t("Send")} title={t("Send")}>
          <Send aria-hidden="true" />
        </Button>
      </div>
      {/* The red mic button already shows listening; the words are for screen readers only. */}
      <p className="sr-only" role="status" aria-live="polite">{status}</p>
    </form>
  )
}
