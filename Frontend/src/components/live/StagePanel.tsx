import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

const STORAGE_PREFIX = 'signsync.live.panel.'

function readOpen(id: string) {
  try {
    return localStorage.getItem(STORAGE_PREFIX + id) !== 'closed'
  } catch {
    return true
  }
}

// A floating panel on the Live stage whose header folds it away, so on a
// small window staff can keep only the panels they use. Open or folded is
// remembered per panel on this computer.
export default function StagePanel({ id, title, subtitle, actions, children, footer, className = '', bodyClassName = '' }: {
  id: string
  title: string
  subtitle?: ReactNode
  // Controls kept in the header, visible even when the panel is folded.
  actions?: ReactNode
  children: ReactNode
  // Kept in view under the scrolling body (e.g. the reply box), hidden with it when folded.
  footer?: ReactNode
  className?: string
  bodyClassName?: string
}) {
  const [open, setOpen] = useState(() => readOpen(id))
  const bodyId = useId()
  function toggle() {
    setOpen(value => {
      try { localStorage.setItem(STORAGE_PREFIX + id, value ? 'closed' : 'open') } catch { /* private mode */ }
      return !value
    })
  }
  return (
    <section aria-label={title} className={`stage-panel flex min-h-0 flex-col rounded-xl ${className}`}>
      <div className="stage-panel-head mb-2 flex shrink-0 items-center gap-2 py-1.5 pl-1.5 pr-3">
        <button type="button" onClick={toggle} aria-expanded={open} aria-controls={bodyId}
          className="flex min-h-10 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 text-left transition-colors duration-150 hover:bg-sky">
          <ChevronDown size={18} aria-hidden="true"
            className={`shrink-0 text-text-2 transition-transform duration-200 motion-reduce:transition-none ${open ? '' : '-rotate-90'}`} />
          <h2 className="min-w-0 truncate text-base font-bold text-ink lg:text-lg">{title}</h2>
          {subtitle && <span className="min-w-0 truncate text-sm font-normal text-text-2">{subtitle}</span>}
        </button>
        {actions}
      </div>
      {/* Folded panels stay mounted (a typed reply or draft survives); the
          wrapper has no display class, so `hidden` really hides it. */}
      <div id={bodyId} hidden={!open} className="custom-scrollbar min-h-0 overflow-y-auto">
        <div className={`px-3 pb-3 lg:px-4 lg:pb-4 [@media(max-height:760px)]:pb-2.5 ${bodyClassName}`}>
          {children}
        </div>
      </div>
      {footer && open && (
        <div className="shrink-0 px-3 pb-3 lg:px-4 lg:pb-4 [@media(max-height:760px)]:pb-2.5">{footer}</div>
      )}
    </section>
  )
}
