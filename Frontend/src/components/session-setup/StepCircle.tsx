// The number of a Session setup card, in a circle (the order to go through them).
export default function StepCircle({ n }: { n: number }) {
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-signal-light text-xl font-bold text-signal tabular-nums" aria-hidden="true">
      {n}
    </span>
  )
}
