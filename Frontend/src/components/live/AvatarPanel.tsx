import { useState } from 'react'
import { ArrowUp, Check, Mic, Square } from 'lucide-react'
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition'
import { useAvatarRenderer } from '../../hooks/useAvatarRenderer'
import { ConversationMessage } from '../../types/message'

const speeds = [0.75, 1, 1.25] as const

interface AvatarPanelProps {
  onSubmitSpeech: (text: string) => void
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
  const [speed, setSpeed] = useState<(typeof speeds)[number]>(1)
  const { isListening, isPaused, transcript, error, start, stop, reset } = speech
  const { isRendering, render } = avatar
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
    ? 'Generating sign animation...'
    : lastMessage
    ? lastMessage.text
    : 'Waiting for spoken input...'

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
    stop()
    // Clear the transcript up front, before the async render call below -
    // not after it. Submit button re-disables (transcript.trim() is now
    // empty) the instant this runs, instead of staying enabled with the
    // same text for the whole render() await, where a fast second click
    // would submit the same speech again.
    reset()
    onSubmitSpeech(text)
    await render(text) // speech -> sign generation, via AvatarService seam
  }

  return (
    <div
      className="relative bg-gradient-to-b from-[#F7FBFF] to-signal-light border border-border rounded-xl2 flex flex-col items-center justify-center p-4"
      style={{ aspectRatio: '16 / 9' }}
    >
      <div className="absolute top-3.5 right-3.5 flex gap-1.5">
        {speeds.map((s) => (
          <button
            key={s}
            onClick={() => setSpeed(s)}
            className={`px-1 py-0.5 rounded-md text-xs flex items-center justify-center border ${
              speed === s ? 'bg-signal text-white border-signal' : 'bg-white text-text-2 border-border'
            }`}
          >
            {s}x
          </button>
        ))}
      </div>

      <div className="relative w-[88px] h-[88px] rounded-full bg-white border border-border flex items-center justify-center">
        {(isListening || isRendering) && (
          <span className="absolute -inset-1.5 rounded-full border-[1.5px] border-signal opacity-0 pulse-ring" />
        )}
        <svg width="34" height="44" viewBox="0 0 34 44" fill="none" stroke="#1B4B66" strokeWidth="2">
          <circle cx="17" cy="8" r="6" />
          <path d="M17 14v18M6 22l11-4 11 4M9 40l8-8 8 8" />
        </svg>
      </div>
      <div className="mt-3.5 text-sm text-text-2 text-center max-w-[450px] leading-relaxed">
        {subtitleText}
      </div>

      <div className="absolute bottom-3.5 left-3.5 right-[92px] bg-black/45 backdrop-blur-sm rounded-lg px-3 py-2 mr-2.5 min-h-[38px] flex items-center">
        <span className={`text-sm leading-snug line-clamp-2 ${error ? 'text-amber' : 'text-white'}`}>
          {error ?? (isListening ? (isPaused ? 'Paused while SignSync speaks...' : 'Listening...') : 'Tap the microphone to speak')}
        </span>
      </div>

      <div className="absolute bottom-3.5 right-3.5 flex gap-1.5">
        <button
          onClick={toggleMic}
          title={isListening ? 'Stop microphone' : 'Start microphone'}
          className={`w-[38px] h-[38px] rounded-lg flex items-center justify-center border transition-colors ${
            isListening ? 'bg-danger text-white border-danger' : 'bg-white text-text-2 border-border'
          }`}
        >
          {isListening ? <Square size={18} /> : <Mic size={18} />}
        </button>
        <button
          onClick={handleSubmit}
          disabled={!transcript.trim()}
          title="Submit for signing"
          className="w-[38px] h-[38px] rounded-lg flex items-center justify-center border transition-colors disabled:opacity-40 disabled:cursor-not-allowed bg-success text-white border-success">
          <Check size={18} />
        </button>
      </div>
    </div>
  )
}