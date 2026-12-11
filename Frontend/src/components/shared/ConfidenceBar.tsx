import { confidenceBand } from '../../utils/confidence'

const LOOK = {
  sure: { track: 'bg-success-light', fill: 'bg-success' },
  unsure: { track: 'bg-amber-light', fill: 'bg-amber' },
  low: { track: 'bg-danger-light', fill: 'bg-danger' },
}

// Decorative meter beside a worded badge; the number and word carry the meaning.
export default function ConfidenceBar({ value }: { value: number }) {
  const look = LOOK[confidenceBand(value)]
  return (
    <div className={`mb-1.5 mt-1 h-[5px] overflow-hidden rounded ${look.track}`} aria-hidden="true">
      <span className={`block h-full rounded ${look.fill}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}
