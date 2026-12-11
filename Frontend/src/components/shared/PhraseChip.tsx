// 'sm' for tight panels (Live's Avatar and reply); still a 32 px target.
export default function PhraseChip({ text, onClick, size = 'md' }: { text: string; onClick?: () => void; size?: 'sm' | 'md' }) {
  const scale = size === 'sm' ? 'min-h-8 px-2.5 py-1 text-sm' : 'min-h-10 px-3.5 py-1.5 text-base'
  const look = `inline-flex max-w-full items-center rounded-md bg-signal-light ${scale} font-medium text-signal-ink [overflow-wrap:anywhere]`
  // Display-only chips (dashboard) are not buttons: nothing happens on click.
  if (!onClick) return <span className={look}>{text}</span>
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${look} border border-transparent text-left transition-[background-color,transform] duration-150 ease-out hover:bg-signal-light-hover active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100`}
    >
      {text}
    </button>
  )
}
