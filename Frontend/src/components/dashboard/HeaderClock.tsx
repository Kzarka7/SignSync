import { useEffect, useState } from 'react'
import { Clock3 } from 'lucide-react'
import { locale } from '../../i18n'

// The current time at the right of the Dashboard header. It changes on the
// minute (a timer set to the next minute, not every second).
export default function HeaderClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer = 0
    const tick = () => {
      const current = new Date()
      setNow(current)
      timer = window.setTimeout(tick, 60_000 - (current.getSeconds() * 1000 + current.getMilliseconds()) + 50)
    }
    timer = window.setTimeout(tick, 60_000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div className="flex items-center gap-3 rounded-xl bg-trust-light px-4 py-2.5 ring-1 ring-inset ring-trust-soft lg:text-right">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-trust to-trust-night text-white" aria-hidden="true">
        <Clock3 size={20} />
      </span>
      <div>
        <time dateTime={now.toISOString()} className="block font-display text-2xl font-bold leading-tight text-ink tabular-nums">
          {now.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })}
        </time>
        <span className="block text-sm text-text-2">
          {now.toLocaleDateString(locale(), { weekday: 'long', month: 'long', day: 'numeric' })}
        </span>
      </div>
    </div>
  )
}
