import { ReactNode, useEffect } from 'react'
import { RotateCcw } from 'lucide-react'
import { AVATAR_SPEEDS, useAvatarRenderer } from '../../hooks/useAvatarRenderer'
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
}

// The speech -> sign side of the Live stage, in one panel: how the avatar
// plays (speed, replay, the signs for the last message) and staff's reply
// (quick phrases and the reply box) right under it.
export default function AvatarPanel({ avatar, lastMessage, children, footer, className = '' }: AvatarPanelProps) {
  const { isPlaying, render, replay, tokens, current, letter, speed, setSpeed } = avatar
  const playable = tokens.some(token => token.kind === 'sign' || token.kind === 'fingerspell')

  // Every new spoken message or quick phrase is turned into signs once.
  const lastId = lastMessage?.id
  const lastText = lastMessage?.text
  useEffect(() => {
    if (lastId && lastText) void render(lastText)
  }, [lastId, lastText, render])

  return (
    <StagePanel id="avatar" title={t("Avatar and reply")} className={className} footer={footer} bodyClassName="flex flex-col gap-3 [@media(max-height:760px)]:gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-text-2">{t("Avatar speed")}</span>
        <div className="flex flex-wrap gap-1.5">
          {playable && !isPlaying && (
            <button type="button" onClick={replay} title={t("Play the signs again")}
              className="keep-size flex h-8 items-center gap-1 rounded-md border border-border bg-surface px-2 text-sm text-text-2 transition-colors duration-150 hover:bg-sky">
              <RotateCcw aria-hidden="true" />{t("Replay")}
            </button>
          )}
          <div className="flex gap-1" role="group" aria-label={t("Avatar speed")}>
            {AVATAR_SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={speed === s}
                onClick={() => setSpeed(s)}
                className={`keep-size flex h-8 min-w-10 items-center justify-center rounded-md border px-1.5 text-sm transition-colors duration-150 ${
                  speed === s ? 'border-signal bg-signal text-white' : 'border-border bg-surface text-text-2 hover:bg-sky'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {tokens.length > 0 ? (
        <div className="rounded-lg border border-border bg-sky px-3 py-2">
          <ol className="flex max-w-full flex-wrap gap-1.5" aria-label={t("Signs for the last message")}>
            {tokens.map((token, index) => {
              if (token.kind === 'word') {
                return <li key={index} title={t("No sign for this word yet")} className="rounded-md border border-dashed border-border px-2.5 py-1 text-base text-text-2">{token.text}</li>
              }
              if (token.kind === 'fingerspell') {
                const spelling = letter?.token === index
                return (
                  <li key={index} title={t("Fingerspell this name")} aria-current={spelling ? 'step' : undefined}
                    className={`rounded-md border px-2.5 py-1 font-mono text-base ${spelling ? 'border-signal bg-signal-light text-signal' : 'border-border bg-surface text-trust'}`}>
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
                  className={`rounded-md px-2.5 py-1 text-base font-semibold ${playing ? 'bg-signal text-white' : 'border border-border bg-surface text-trust'}`}>
                  {token.label.replace(/_/g, ' ')}
                </li>
              )
            })}
          </ol>
          {tokens.some(t => t.kind === 'word') && (
            <p className="mt-1.5 text-sm text-text-2">{t("Dashed words have no sign yet.")}</p>
          )}
        </div>
      ) : (
        <p className="text-base text-text-2">{t("When staff speak or type, the avatar signs it.")}</p>
      )}

      {children}
    </StagePanel>
  )
}
