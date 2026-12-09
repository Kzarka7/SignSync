export default function PhraseChip({ text, onClick }: { text: string; onClick?: () => void }) {
  const look = 'inline-flex min-h-10 max-w-full items-center rounded-md bg-signal-light px-3.5 py-1.5 text-base font-medium text-signal-ink [overflow-wrap:anywhere]'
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
