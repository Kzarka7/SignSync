import { RotateCcw, Square } from 'lucide-react'

// Controls shared by the Live stage cards (Avatar and reply, Sign
// recognition), so a control that does the same job looks the same in both:
// one replay button, one segmented choice (speeds, languages), one sign chip.

// A sign shown as a token: the avatar's signs for staff's message and the
// signer's glosses use the same chip.
export const SIGN_CHIP = 'rounded-md border px-2.5 py-1 text-base font-semibold'

const SEGMENT = 'keep-size inline-flex h-11 min-w-11 items-center justify-center border px-2.5 text-sm font-semibold transition-colors duration-150 disabled:opacity-55'

export function Segmented<T extends string | number>({ label, options, value, onChange, disabled }: {
  label: string
  options: readonly { value: T; label: string; title?: string }[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
}) {
  return (
    <div className="flex" role="group" aria-label={label}>
      {options.map((option, index) => {
        const on = option.value === value
        return (
          <button key={String(option.value)} type="button" aria-pressed={on} title={option.title} disabled={disabled}
            onClick={() => onChange(option.value)}
            className={`${SEGMENT} ${index === 0 ? 'rounded-l-lg' : '-ml-px'} ${index === options.length - 1 ? 'rounded-r-lg' : ''} ${
              on ? 'relative border-signal bg-signal-light text-signal' : 'border-border bg-surface text-text-2 enabled:hover:bg-sky'}`}>
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export const speedOptions = <T extends number>(speeds: readonly T[]) => speeds.map(speed => ({ value: speed, label: `${speed}x` }))

// Replay (or stop while playing): the same icon and 44 x 44 size everywhere on Live.
// With `text`, the button shows a word beside the icon (Avatar and reply: "Replay").
export function ReplayButton({ playing = false, onClick, label, stopLabel, disabled, text }: {
  text?: string
  playing?: boolean
  onClick: () => void
  label: string
  stopLabel?: string
  disabled?: boolean
}) {
  const name = playing && stopLabel ? stopLabel : label
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={name} title={name}
      className={`${text ? 'gap-1.5 px-3 text-sm font-semibold' : 'icon-btn'} inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-surface text-text-2 transition-colors duration-150 enabled:hover:bg-sky disabled:opacity-55`}>
      {playing && stopLabel ? <Square aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
      {text}
    </button>
  )
}

// The two Live replays (Avatar and reply: staff's message; Sign recognition:
// the signer's sentence) take turns: the one playing shows Stop, the other
// is disabled until it ends.
export type ActiveReplay = 'avatar' | 'signer' | null
export function replayStates(active: ActiveReplay) {
  return {
    avatar: { playing: active === 'avatar', locked: active === 'signer' },
    signer: { playing: active === 'signer', locked: active === 'avatar' },
  }
}
