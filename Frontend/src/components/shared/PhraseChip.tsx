export default function PhraseChip({ text, onClick }: { text: string; onClick?: () => void }) {
  // Display-only chips (dashboard) are not buttons: nothing happens on click.
  if (!onClick) {
    return (
      <span className="inline-flex items-center bg-signal-light text-[#0c447c] rounded-md px-3.5 py-1.5 text-sm font-medium">
        {text}
      </span>
    )
  }
  return (
    <button
      onClick={onClick}
      className="cursor-default inline-flex items-center bg-signal-light text-[#0c447c] rounded-md px-3.5 py-1.5 text-sm font-medium hover:bg-[#dcecfb] transition-colors"
    >
      {text}
    </button>
  )
}
