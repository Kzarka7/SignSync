import { ArrowRight } from 'lucide-react'
import Card from '../shared/Card'
import Button from '../shared/Button'
import { t } from '../../i18n'

interface SessionReadyCardProps {
  devicesBlocked: boolean
  devicesChecking: boolean
  onBegin: () => void
}

// The page's one main action, placed first in the right-hand column so it
// is in view at 1366×768 without scrolling (S1).
export default function SessionReadyCard({ devicesBlocked, devicesChecking, onBegin }: SessionReadyCardProps) {
  return (
    <Card className="p-4 shadow-sm sm:p-5">
      <h2 className="text-xl font-bold text-ink">{t("Ready to begin?")}</h2>
      <p className="mt-1 text-base leading-relaxed text-text-2" aria-live="polite">
        {devicesBlocked
          ? t("The camera and microphone need to work before you can begin. See Devices below.")
          : devicesChecking
            ? t("Checking your camera and microphone. This only takes a moment.")
            : t("The camera turns on when the conversation opens. Press Start recognition when the signer is ready.")}
      </p>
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
