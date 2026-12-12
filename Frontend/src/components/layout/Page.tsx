import { HTMLAttributes } from 'react'

// One page frame for every user page: centred, one of two widths, and no
// padding of its own (the <main> element already pads every page).
// wide: task and record pages (Dashboard, Setup, History, Summary, Learn, FAQ).
// narrow: settings-like pages (Settings, Privacy).
const WIDTHS = { wide: 'max-w-[1440px]', narrow: 'max-w-[1100px]' } as const

export default function Page({
  width = 'wide',
  className = '',
  ...rest
}: HTMLAttributes<HTMLDivElement> & { width?: keyof typeof WIDTHS }) {
  return <div {...rest} className={`mx-auto w-full min-w-0 ${WIDTHS[width]} ${className}`.trim()} />
}
