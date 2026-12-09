import { useEffect } from 'react'
import { Check, Mic, RotateCcw, Square } from 'lucide-react'
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition'
import { AVATAR_SPEEDS, useAvatarRenderer } from '../../hooks/useAvatarRenderer'
import { ConversationMessage } from '../../types/message'
import AvatarView from '../avatar/AvatarView'
import { t } from '../../i18n'

interface AvatarPanelProps {
  onSubmitSpeech: (text: string, confidence: number | null) => void
  // Instantiated once in LiveConversationPage (not here) so CameraPanel's
  // status indicator can read the same isListening/isRendering/isPlaying
  // state instead of a second, disconnected copy of it.
  speech: ReturnType<typeof useSpeechRecognition>
  avatar: ReturnType<typeof useAvatarRenderer>
  // Most recent submitted speech-to-text result or selected quick phrase,
  // read off the same `messages` state LiveConversationPage already
  // tracks (via useTranslationStream) - not a separate subtitle store.
  // Kept showing here once the live transcript clears after submission,
  // and equally for a quick phrase, since a phrase goes through that same
  // messages flow.
  lastMessage?: ConversationMessage
}

// Renders the FSL avatar area (speech -> sign direction). Speech
// recognition and sign-generation state both live in the parent (see
// hooks/useSpeechRecognition.ts and hooks/useAvatarRenderer.ts) - this
// component just presents them and drives the interactions.
export default function AvatarPanel({ onSubmitSpeech, speech, avatar, lastMessage }: AvatarPanelProps) {
  const { isListening, isPaused, transcript, confidence, error, start, stop, reset } = speech
  const { isRendering, isPlaying, render, replay, tokens, signs, current, speed, setSpeed, bindEngine } = avatar
  const currentSign = current >= 0 ? signs[current] : null

  // Every new spoken message or quick phrase is turned into signs once.
  const lastId = lastMessage?.id
  const lastText = lastMessage?.text
  useEffect(() => {
    if (lastId && lastText) void render(lastText)
  }, [lastId, lastText, render])
  // Same caption shown in the microphone/input area, reused here as the
  // subtitle below the avatar - no second transcript/message state:
  // - live transcript wins while the mic is actively picking up speech
  // - otherwise, while listening (before any words land), show the
  //   generating state
  // - otherwise fall back to the last submitted speech-to-text result or
  //   selected quick phrase (the `lastMessage` prop, sourced from the same
  //   `messages` state the parent already tracks)
  // - and if none of the above apply yet, the waiting placeholder

  const subtitleText = transcript
    ? transcript
    : isListening
    ? t('Listening for speech to sign...')
    : lastMessage
    ? lastMessage.text
    : t('Waiting for spoken input...')

  function toggleMic() {
    if (isListening) {
      stop()
      reset()
    } 
    else start()
  }

  async function handleSubmit() {
    const text = transcript.trim()
    if (!text) return
    const measured = confidence
    stop()
    // Clear the transcript up front, before the async render call below -
    // not after it. Submit button re-disables (transcript.trim() is now
    // empty) the instant this runs, instead of staying enabled with the
    // same text for the whole render() await, where a fast second click
    // would submit the same speech again.
    reset()
    // The new message reaches this panel as lastMessage, which renders it.
    onSubmitSpeech(text, measured)
  }

  return (
    <div
      className="relative bg-gradient-to-b from-surface-tint to-signal-light border border-border rounded-xl2 flex flex-col items-center justify-center p-4"
      style={{ minHeight: 300 }}
      aria-label={t("Sign avatar")}
    >
      <div className="absolute top-3.5 right-3.5 flex gap-1.5">
        {signs.length > 0 && !isPlaying && (
          <button type="button" onClick={replay} title={t("Play the signs again")} aria-label={t("Play the signs again")}
            className="px-1.5 py-0.5 rounded-md text-xs flex items-center gap-1 border bg-white text-text-2 border-border">
            <RotateCcw size={12} />{" "}{t("Replay")}
          </button>
        )}
        {AVATAR_SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={speed === s}
            onClick={() => setSpeed(s)}
            className={`px-1 py-0.5 rounded-md text-xs flex items-center justify-center border ${
              speed === s ? 'bg-signal text-white border-signal' : 'bg-white text-text-2 border-border'
            }`}
          >
            {s}x
          </button>
        ))}
      </div>

      <div className="mt-6 mb-16 flex w-full flex-col items-center">
        <AvatarView label={currentSign} active={isPlaying || isListening || isRendering} onEngine={bindEngine} />
        {!currentSign && (
          <div className="mt-3.5 text-base text-text-2 text-center max-w-[450px] leading-relaxed">{subtitleText}</div>
        )}
        {tokens.length > 0 && (
          <ol className="mt-3 flex max-w-full flex-wrap justify-center gap-1.5" aria-label={t("Signs for the last message")}>
            {tokens.map((token, index) => {
              if (token.kind === 'word') {
                return <li key={index} title={t("No sign for this word yet")} className="rounded-md border border-dashed border-border px-2 py-0.5 text-xs text-text-2">{token.text}</li>
              }
              if (token.kind === 'fingerspell') {
                return <li key={index} title={t("Fingerspell this name")} className="rounded-md border border-border bg-sky px-2 py-0.5 font-mono text-xs text-trust">{token.text.split('').join('-')}</li>
              }
              const signIndex = tokens.slice(0, index).filter(t => t.kind === 'sign').length
              const playing = signIndex === current
              return (
                <li key={index} aria-current={playing ? 'step' : undefined}
                  className={`rounded-md px-2 py-0.5 text-xs font-semibold ${playing ? 'bg-signal text-white' : 'bg-white text-trust border border-border'}`}>
                  {token.label.replace(/_/g, ' ')}
                </li>
              )
            })}
          </ol>
        )}
        {tokens.some(t => t.kind === 'word') && (
          <p className="mt-1.5 text-xs text-text-2">{t("Dashed words have no sign yet.")}</p>
        )}
      </div>

      <div className="absolute bottom-3.5 left-3.5 right-[92px] bg-black/45 backdrop-blur-sm rounded-lg px-3 py-2 mr-2.5 min-h-[38px] flex items-center">
        <span className={`text-sm leading-snug line-clamp-2 ${error ? 'text-amber' : 'text-white'}`}>
          {error ?? (isListening ? (isPaused ? t("Paused while SignSync speaks...") : t("Listening...")) : t("Tap the microphone to speak"))}
        </span>
      </div>

      <div className="absolute bottom-3.5 right-3.5 flex gap-1.5">
        <button
          onClick={toggleMic}
          title={isListening ? t("Stop microphone") : t("Start microphone")}
          className={`w-[38px] h-[38px] rounded-lg flex items-center justify-center border transition-colors ${
            isListening ? 'bg-danger text-white border-danger' : 'bg-white text-text-2 border-border'
          }`}
        >
          {isListening ? <Square size={18} /> : <Mic size={18} />}
        </button>
        <button
          onClick={handleSubmit}
          disabled={!transcript.trim()}
          title={t("Submit for signing")}
          className="w-[38px] h-[38px] rounded-lg flex items-center justify-center border transition-colors disabled:opacity-40 disabled:cursor-not-allowed bg-success text-white border-success">
          <Check size={18} />
        </button>
      </div>
    </div>
  )
}