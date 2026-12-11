import { ReactNode, useEffect, useId, useRef } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import Button from './Button'

// Modal confirmation for destructive actions. Focus starts on the safe choice,
// Tab stays inside, Escape cancels, and focus returns to where it was.
export default function ConfirmDialog({ title, children, confirmLabel, cancelLabel, onConfirm, onCancel, busy = false }: {
  title: string
  children: ReactNode
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
  busy?: boolean
}) {
  const id = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const onCancelRef = useRef(onCancel)
  onCancelRef.current = onCancel

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    cancel.current?.focus()
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onCancelRef.current() }
      if (event.key !== 'Tab') return
      const controls = dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled])')
      if (!controls?.length) return
      const first = controls[0], last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', keyboard)
    return () => { document.removeEventListener('keydown', keyboard); previous?.focus() }
  }, [])

  return (
    <div className="dialog-overlay-in fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4" role="presentation">
      <div ref={dialog} role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
        className="dialog-panel-in w-full max-w-md rounded-xl2 border border-border bg-surface p-5 shadow-2xl sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger-light text-danger" aria-hidden="true"><AlertTriangle size={23} /></span>
          <div className="min-w-0">
            <h2 id={`${id}-title`} className="text-xl font-bold text-ink">{title}</h2>
            <div id={`${id}-description`} className="mt-2 text-base leading-relaxed text-text-2">{children}</div>
          </div>
          <button type="button" onClick={onCancel} aria-label={cancelLabel}
            className="-mr-2 -mt-2 ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-text-2 transition-[background-color,transform] duration-150 ease-out hover:bg-sky active:scale-[0.97] motion-reduce:transition-none"><X size={22} /></button>
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <Button ref={cancel} size="lg" onClick={onCancel} className="justify-center">{cancelLabel}</Button>
          <Button size="lg" variant="danger-solid" loading={busy} onClick={onConfirm} className="justify-center">{confirmLabel}</Button>
        </div>
      </div>
    </div>
  )
}
