import Card from '../shared/Card'
import StepCircle from './StepCircle'
import { t } from '../../i18n'

interface SessionDetailsProps {
  sessionName: string
  onSessionNameChange: (value: string) => void
  // What the session is called if left empty (said in the hint).
  defaultName: string
}

export default function SessionDetails({ sessionName, onSessionNameChange, defaultName }: SessionDetailsProps) {
  return (
    <Card className="tint-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <StepCircle n={1} />
        <div className="min-w-0">
          <label htmlFor="session-name" className="block text-xl font-bold text-ink">
            {t("Session name")}{" "}<span className="text-base font-normal text-text-2">{t("(optional)")}</span>
          </label>
          <p id="session-name-hint" className="mt-1 text-base text-text-2">{t("Helps you find this conversation in History. Left empty, it is called {name}.", { name: defaultName })}</p>
        </div>
      </div>
      <input
        id="session-name"
        type="text"
        value={sessionName}
        onChange={(e) => onSessionNameChange(e.target.value)}
        placeholder={t("e.g. Registrar's office, 2nd floor")}
        aria-describedby="session-name-hint"
        className="mt-3 min-h-12 w-full rounded-lg border border-border bg-surface px-3 text-base font-medium text-ink placeholder:text-text-2 focus-visible:outline-offset-2 focus-visible:[outline-width:3px]"
      />
    </Card>
  )
}
