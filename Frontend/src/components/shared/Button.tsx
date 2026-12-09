import { ButtonHTMLAttributes, ReactNode, forwardRef } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode
  variant?: 'default' | 'primary' | 'primary-ghost' | 'danger' | 'danger-solid'
  size?: 'md' | 'sm'
}

const variants = {
  default: 'bg-white border-border text-ink hover:bg-sky',
  primary: 'bg-signal border-signal text-white hover:bg-signal-hover',
  'primary-ghost': 'bg-signal-light border-signal text-signal',
  danger: 'bg-danger-light border-danger-border text-danger-ink',
  'danger-solid': 'bg-danger border-danger text-white hover:bg-danger-hover',
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { children, variant = 'default', size = 'md', className = '', ...rest }, ref,
) {
  const sizing = size === 'sm' ? 'py-2 px-2 text-sm' : 'py-2.5 px-2.5 text-md'
  return (
    <button
      ref={ref}
      className={`inline-flex items-center gap-2 font-semibold rounded-lg border transition-colors ${sizing} ${variants[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
})

export default Button
