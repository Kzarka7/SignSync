import { ButtonHTMLAttributes, ReactNode, forwardRef } from 'react'
import { Loader2 } from 'lucide-react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode
  variant?: 'default' | 'primary' | 'primary-ghost' | 'danger' | 'danger-solid'
  /** sm: 40 px, secondary controls · md: 44 px, the default · lg: 48 px, a page's main actions. */
  size?: 'sm' | 'md' | 'lg'
  /** Shows a spinner, sets aria-busy and blocks clicks until the work is done. */
  loading?: boolean
}

// Hover only where it can't stick on a disabled button; every variant keeps
// a visible border so it reads as a button (DESIGN.md, "sturdy and obvious").
const variants = {
  default: 'bg-surface border-border text-ink enabled:hover:bg-sky enabled:hover:border-border-strong',
  primary: 'bg-signal border-signal text-white enabled:hover:bg-signal-hover enabled:hover:border-signal-hover',
  'primary-ghost': 'bg-signal-light border-signal text-signal enabled:hover:bg-signal-light-hover',
  danger: 'bg-danger-light border-danger-border text-danger-ink enabled:hover:border-danger',
  'danger-solid': 'bg-danger border-danger text-white enabled:hover:bg-danger-hover enabled:hover:border-danger-hover',
}

const sizes = {
  sm: 'min-h-10 px-3 py-1.5 text-sm',
  md: 'min-h-11 px-4 py-2 text-base',
  lg: 'min-h-12 px-5 py-2.5 text-base',
}

// Press: a quick 0.97 scale on :active (transform only, so it never moves
// the layout); colors ease over 150 ms. Both are off with reduced motion.
const base = 'inline-flex items-center gap-2 rounded-lg border font-semibold select-none [touch-action:manipulation] '
  + 'transition-[background-color,border-color,color,transform] duration-150 ease-out enabled:active:scale-[0.97] '
  + 'focus-visible:outline-offset-2 focus-visible:[outline-width:3px] disabled:cursor-not-allowed disabled:opacity-55 motion-reduce:transition-none motion-reduce:enabled:active:scale-100'

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { children, variant = 'default', size = 'md', loading = false, disabled, className = '', type = 'button', ...rest }, ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 size={18} className="shrink-0 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  )
})

export default Button
