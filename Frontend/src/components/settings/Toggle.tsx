// 40 × 24 px switch inside a 44 px hit area. The knob moves with transform,
// not `left` (F10), so it never triggers layout.
export default function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="group -m-2.5 inline-flex shrink-0 items-center justify-center rounded-full p-2.5"
    >
      <span
        aria-hidden="true"
        className={`relative block h-6 w-10 rounded-full border transition-colors duration-150 ease-out motion-reduce:transition-none ${checked ? 'border-signal bg-signal' : 'border-text-2 bg-muted-strong'}`}
      >
        <span
          className={`absolute left-[3px] top-[3px] h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 ease-out motion-reduce:transition-none ${checked ? 'translate-x-4' : 'translate-x-0'}`}
        />
      </span>
    </button>
  )
}
