import { useEffect } from 'react'
import { RotateCcw } from 'lucide-react'
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition'
import { AVATAR_SPEEDS, useAvatarRenderer } from '../../hooks/useAvatarRenderer'
import { ConversationMessage } from '../../types/message'
import AvatarView from '../avatar/AvatarView'
import { t } from '../../i18n'

interface AvatarPanelProps {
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
export default function AvatarPanel({ speech, avatar, lastMessage }: AvatarPanelProps) {
  const { isListening, transcript } = speech
  const { isRendering, isPlaying, render, replay, tokens, signs, current, letter, speed, setSpeed, bindEngine } = avatar
  const currentSign = current >= 0 ? signs[current] : null
  const playable = tokens.some(token => token.kind === 'sign' || token.kind === 'fingerspell')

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

  return (
    <section
      className="flex flex-col items-center rounded-xl2 border border-border bg-gradient-to-b from-surface-tint to-signal-light p-4"
      aria-label={t("Sign avatar")}
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-ink">{t("Avatar")}<span className="text-sm font-normal text-text-2"> · {t("signs what staff say")}</span></h2>
        <div className="flex gap-1.5">
          {playable && !isPlaying && (
            <button type="button" onClick={replay} title={t("Play the signs again")}
              className="flex h-8 items-center gap-1 rounded-md border border-border bg-surface px-2 text-sm text-text-2 transition-colors duration-150 hover:bg-sky">
              <RotateCcw size={14} aria-hidden="true" />{t("Replay")}
            </button>
          )}
          <div className="flex gap-1" role="group" aria-label={t("Avatar speed")}>
            {AVATAR_SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={speed === s}
                onClick={() => setSpeed(s)}
                className={`flex h-8 min-w-10 items-center justify-center rounded-md border px-1.5 text-sm transition-colors duration-150 ${
                  speed === s ? 'border-signal bg-signal text-white' : 'border-border bg-surface text-text-2 hover:bg-sky'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-2 flex w-full flex-col items-center">
        <div className="relative flex w-full justify-center">
          <AvatarView label={currentSign} active={isPlaying || isListening || isRendering} onEngine={bindEngine} />
          {/* Fingerspelled names: the avatar has no A-Z animations yet, so each letter is shown over it. */}
          {letter && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-live="polite">
              <span aria-label={t("Fingerspelling {letter}", { letter: letter.char })}
                className="flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-signal bg-white/90 font-mono text-5xl font-bold text-signal shadow">
                {letter.char}
              </span>
            </div>
          )}
        </div>
        {!currentSign && !letter && (
          <div className="mt-2 max-w-[450px] text-center text-base leading-relaxed text-text-2">{subtitleText}</div>
        )}
        {tokens.length > 0 && (
          <ol className="mt-3 flex max-w-full flex-wrap justify-center gap-1.5" aria-label={t("Signs for the last message")}>
            {tokens.map((token, index) => {
              if (token.kind === 'word') {
                return <li key={index} title={t("No sign for this word yet")} className="rounded-md border border-dashed border-border px-2 py-0.5 text-xs text-text-2">{token.text}</li>
              }
              if (token.kind === 'fingerspell') {
                const spelling = letter?.token === index
                return (
                  <li key={index} title={t("Fingerspell this name")} aria-current={spelling ? 'step' : undefined}
                    className={`rounded-md border px-2 py-0.5 font-mono text-xs ${spelling ? 'border-signal bg-signal-light text-signal' : 'border-border bg-sky text-trust'}`}>
                    {token.text.split('').map((ch, i) => (
                      <span key={i}>
                        {i > 0 ? '-' : ''}
                        <span className={spelling && letter.index === i ? 'rounded bg-signal px-0.5 font-bold text-white' : undefined}>{ch}</span>
                      </span>
                    ))}
                  </li>
                )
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

    </section>
  )
}