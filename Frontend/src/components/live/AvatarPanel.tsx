import { ReactNode, useEffect } from 'react'
import { ReplayButton, SIGN_CHIP } from './LiveControls'
import { useAvatarRenderer } from '../../hooks/useAvatarRenderer'
import { ConversationMessage } from '../../types/message'
import { t } from '../../i18n'
import StagePanel from './StagePanel'

interface AvatarPanelProps {
  // Instantiated once in LiveConversationPage, which also mounts the avatar
  // itself on the stage, so this panel and the stage share one player.
  avatar: ReturnType<typeof useAvatarRenderer>
  // Most recent spoken, typed or quick-phrase message: turned into signs once.
  lastMessage?: ConversationMessage
  // The staff reply controls (quick phrases, reply box) share this panel.
  children?: ReactNode
  // The reply box: pinned under the scrolling part so it is always in view.
  footer?: ReactNode
  className?: string
  // Replay: plays the signs again; the page also prints the message on the subtitle and says it.
  onReplay?: () => void
  // Replay turn-taking with Sign recognition's replay (LiveControls.replayStates).
  replayPlaying?: boolean
  replayLocked?: boolean
  onStopReplay?: () => void
}

// The speech -> sign side of the Live stage, in one panel: how the avatar
// plays (speed, replay, the signs for the last message) and staff's reply
// (quick phrases and the reply box) right under it.
export default function AvatarPanel({ avatar, lastMessage, children, footer, className = '', onReplay, replayPlaying = false, replayLocked = false, onStopReplay }: AvatarPanelProps) {
  const { isPlaying, render, replay: replaySigns, tokens, current, letter, queued } = avatar
  const playable = tokens.some(token => token.kind === 'sign' || token.kind === 'fingerspell')

  // Every new spoken message or quick phrase is turned into signs once.
  // One arriving while the avatar signs waits its turn; a quick phrase already playing or waiting is not added again (plan E6).
  const lastId = lastMessage?.id
  const lastPhrase = lastMessage?.source === 'phrase'
  const replyText = lastMessage?.text
  useEffect(() => {
    if (lastId && replyText) void render(replyText, { phrase: lastPhrase })
  }, [lastId, replyText, lastPhrase, render])
  // The sentence above the chips is the reply being signed, in step with its signs.
  const lastText = avatar.text ?? replyText

  return (
    <StagePanel id="avatar" title={t("Avatar and reply")} className={className} footer={footer} bodyClassName="flex flex-col gap-3 !pb-0 [@media(max-height:760px)]:gap-2">
      {/* The last reply's final words above its signs, in the same card, size and type as Sign recognition's
          sentence and sign chips (owner 2026-12-17). Spoken, typed and quick-phrase replies alike. */}
      <div className="tint-card rounded-lg px-3 py-2.5">
        <p className={`flex min-h-11 items-center font-display font-extrabold leading-tight [overflow-wrap:anywhere] ${lastText ? 'text-2xl text-ink lg:text-3xl' : 'text-base font-normal text-text-2'}`}
          aria-label={lastText ? t("Last reply: {reply}", { reply: lastText }) : undefined}>
          <span className="line-clamp-3">{lastText ?? t("When staff speak or type, the avatar signs it.")}</span>
        </p>
        {tokens.length > 0 && (
          <>
            <ol className="mt-2 flex max-w-full flex-wrap gap-1.5" aria-label={t("Signs for the last message")}>
              {tokens.map((token, index) => {
                if (token.kind === 'word') {
                  return <li key={index} title={t("No sign for this word yet")} className="rounded-md border border-dashed border-border px-2.5 py-1 text-base text-text-2">{token.text}</li>
                }
                if (token.kind === 'fingerspell') {
                  const spelling = letter?.token === index
                  return (
                    <li key={index} title={t("Fingerspell this name")} aria-current={spelling ? 'step' : undefined}
                      className={`rounded-md border px-2.5 py-1 font-mono text-base ${spelling ? 'border-signal bg-signal-light text-signal' : 'border-border bg-transparent text-text-2'}`}>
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
                    className={`${SIGN_CHIP} ${playing ? 'border-signal bg-signal text-white' : 'border-border bg-transparent text-text-2'}`}>
                    {token.label.replace(/_/g, ' ')}
                  </li>
                )
              })}
            </ol>
            {tokens.some(t => t.kind === 'word') && (
              <p className="mt-1.5 text-sm text-text-2">{t("Dashed words have no sign yet.")}</p>
            )}
            {queued > 0 && (
              <p className="mt-1.5 text-sm font-semibold text-text-2" aria-live="polite">
                {queued === 1 ? t("1 more reply waiting") : t("{count} more replies waiting", { count: queued })}
              </p>
            )}
          </>
        )}
      </div>

      {/* Replay sits under the signs it plays again. */}
      <div>
        <ReplayButton playing={replayPlaying} onClick={replayPlaying && onStopReplay ? onStopReplay : (onReplay ?? replaySigns)}
          disabled={replayLocked || (!replayPlaying && (!playable || isPlaying))}
          label={t("Play the signs again")} stopLabel={t("Stop")} text={replayPlaying ? t("Stop") : t("Replay")} />
      </div>

      {children}
    </StagePanel>
  )
}
