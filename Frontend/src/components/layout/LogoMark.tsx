import { Hand } from 'lucide-react'

// The SignSync mark: one solid tile with a hand, the same in the full
// sidebar and in the icon rail. Decorative; the link or button around it
// carries the name.
export default function LogoMark() {
  return (
    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-on-trust text-trust">
      <Hand size={18} strokeWidth={2.25} />
    </span>
  )
}
