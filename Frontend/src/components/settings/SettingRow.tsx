import { ReactNode } from 'react'

export default function SettingRow({ label, description, control }: { label: string; description: string; control: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border py-4 last:border-none">
      <div className="min-w-0">
        <div className="text-base font-semibold">{label}</div>
        <div className="mt-0.5 text-base text-text-2">{description}</div>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}
