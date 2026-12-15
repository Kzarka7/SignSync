import Card from '../shared/Card'
import StepCircle from './StepCircle'
import { t } from '../../i18n'

interface SessionDetailsProps {
  sessionName: string
  onSessionNameChange: (value: string) => void
}

export default function SessionDetails({ sessionName, onSessionNameChange }: SessionDetailsProps) {
  return (
    <Card className="tint-card p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <StepCircle n={1} />
        <div className="min-w-0">
          <label htmlFor="session-name" className="block text-xl font-bold text-ink">
            {t("Session name")}
          </label>
          <p id="session-name-hint" className="text-base text-text-2">{t("Helps you find this conversation in History.")}</p>
        </div>
      </div>
      <input
        id="session-name"
        type="text"
        value={sessionName}
        onChange={(e) => onSessionNameChange(e.target.value)}
        placeholder={t("e.g. Asking about enrollment")}
        required
        autoComplete="off"
        aria-describedby="session-name-hint"
        className="mt-3 min-h-12 w-full rounded-lg border border-border bg-surface px-3 text-base font-medium text-ink placeholder:font-normal placeholder:text-placeholder focus-visible:outline-offset-2 focus-visible:[outline-width:3px]"
      />
    </Card>
  )
}
