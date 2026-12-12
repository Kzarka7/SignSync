import { ReactNode } from 'react'

export default function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string
  description?: string
  actions?: ReactNode
  // Replaces the default paper, border and lift (Home uses its own surface).
  className?: string
}) {
  return (
    <header className={`mb-6 flex flex-col gap-4 rounded-xl2 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between ${className ?? 'border border-border bg-surface shadow-sm'}`}>
      <div className="min-w-0">
        <h1 className="text-balance font-display text-3xl font-bold tracking-tight text-ink [overflow-wrap:anywhere]">{title}</h1>
        {description && <p className="mt-1.5 text-base leading-relaxed text-text-2">{description}</p>}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </header>
  )
}
