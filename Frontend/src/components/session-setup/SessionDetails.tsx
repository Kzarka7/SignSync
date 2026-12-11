import Card from '../shared/Card'
import { t } from '../../i18n'

interface SessionDetailsProps {
  sessionName: string
  onSessionNameChange: (value: string) => void
  // Shown as the placeholder: what the session will be called if left empty (S5).
  defaultName: string
}

export default function SessionDetails({ sessionName, onSessionNameChange, defaultName }: SessionDetailsProps) {
  return (
    <Card className="p-4 shadow-sm sm:p-5">
      <label htmlFor="session-name" className="block text-xl font-bold text-ink">
        {t("Session name")}{" "}<span className="text-base font-normal text-text-2">{t("(optional)")}</span>
      </label>
      <p id="session-name-hint" className="mt-1 text-base text-text-2">{t("Helps you find this conversation in History. Left empty, it is named after the setting and time.")}</p>
      <input
        id="session-name"
        type="text"
        value={sessionName}
        onChange={(e) => onSessionNameChange(e.target.value)}
        placeholder={defaultName}
        aria-describedby="session-name-hint"
        className="mt-3 min-h-12 w-full rounded-lg border border-border bg-surface px-3 text-base font-medium text-ink placeholder:text-text-2 focus-visible:outline-offset-2 focus-visible:[outline-width:3px]"
      />
    </Card>
  )
}
