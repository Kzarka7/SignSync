import { HTMLAttributes, ReactNode } from 'react'

// Paper on Morning Sky with a hairline border; no shadow of its own
// (DESIGN.md, Border-First Rule). min-w-0 so a card inside a grid or flex
// row wraps its content instead of widening the row (H1).
export default function Card({ children, className = '', ...rest }: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`min-w-0 rounded-xl2 border border-border bg-surface p-5 ${className}`} {...rest}>
      {children}
    </div>
  )
}
