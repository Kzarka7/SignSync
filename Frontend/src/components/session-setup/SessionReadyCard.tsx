import { ArrowRight } from 'lucide-react'
import Card from '../shared/Card'
import StepCircle from './StepCircle'
import Button from '../shared/Button'
import { t } from '../../i18n'

interface SessionReadyCardProps {
  devicesBlocked: boolean
  devicesChecking: boolean
  onBegin: () => void
}

// The page's one main action, last in the order (as in the first version of the app).
export default function SessionReadyCard({ devicesBlocked, devicesChecking, onBegin }: SessionReadyCardProps) {
  return (
    <Card className="tint-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <StepCircle n={4} />
        <div className="min-w-0">
      <h2 className="text-xl font-bold text-ink">{t("Ready to begin?")}</h2>
      <p className="mt-1 text-base leading-relaxed text-text-2" aria-live="polite">
        {devicesBlocked
          ? t("The camera and microphone need to work before you can begin. See Devices above.")
          : devicesChecking
            ? t("Checking your camera and microphone. This only takes a moment.")
            : t("In the conversation, turn on the camera, then press Start recognition when the signer is ready.")}
      </p>
        </div>
      </div>
      <Button
        variant="primary"
        size="lg"
        className="mt-4 w-full justify-center text-lg"
        disabled={devicesBlocked || devicesChecking}
        loading={devicesChecking}
        onClick={onBegin}
      >
        {t("Begin conversation")}
        <ArrowRight size={20} aria-hidden="true" />
      </Button>
    </Card>
  )
}
