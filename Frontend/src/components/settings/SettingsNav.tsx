import { useState } from 'react'
import { t } from '../../i18n'

// Each entry scrolls to the section with that id on the Settings page.
// Everyday settings first; Recognition also covers Sign corrections below it.
const sections = [
  { id: 'display-settings', label: 'Display' },
  { id: 'speech-output-settings', label: 'Speech output' },
  { id: 'recognition-settings', label: 'Recognition' },
  { id: 'privacy-settings', label: 'Privacy and your data' },
  { id: 'developer-settings', label: 'Developer' },
]

export default function SettingsNav({ onSelect }: { onSelect: (sectionId: string) => void }) {
  const [active, setActive] = useState(sections[0].id)

  return (
    <nav aria-label={t("Settings sections")} className="flex flex-col gap-0.5 md:sticky md:top-4 md:self-start">
      {sections.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-current={active === id ? 'true' : undefined}
          onClick={() => {
            setActive(id)
            onSelect(id)
          }}
          className={`px-3 py-2.5 rounded-lg text-left text-base font-medium cursor-pointer hover:bg-signal-light ${
            active === id ? 'bg-signal-light-active text-signal' : 'text-text-2'
          }`}
        >
          {t(label)}
        </button>
      ))}
    </nav>
  )
}
