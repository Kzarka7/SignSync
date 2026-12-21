import { ArrowRight } from 'lucide-react'
import Card from '../shared/Card'
import StepCircle from './StepCircle'
import Button from '../shared/Button'
import { t } from '../../i18n'
import type { BeginBlock } from './beginBlock'

interface SessionReadyCardProps {
  // Why Begin is held back (camera or server missing, a check running, no name), or null.
  block: BeginBlock
  // A check on Devices needs attention (plan F1): Begin still works, and says so.
  warning?: boolean
  onBegin: () => void
}

const REASONS: Record<Exclude<BeginBlock, null>, string> = {
  devices: 'The camera and microphone need to work before you can begin. See Devices above.',
  server: 'The SignSync server needs to be running before you can begin. See Devices above.',
  checking: 'Checking your camera, microphone and the server. This only takes a moment.',
  // Begin waits for a session name (owner, 2026-12-15).
  name: 'Name the session above to begin.',
}

// The page's one main action, last in the order (as in the first version of the app).
export default function SessionReadyCard({ block, warning = false, onBegin }: SessionReadyCardProps) {
  return (
    <Card className="tint-card p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <StepCircle n={4} />
        <div className="min-w-0">
      <h2 className="text-xl font-bold text-ink">{t("Ready to begin?")}</h2>
      <p className="text-base leading-relaxed text-text-2" aria-live="polite">
        {block
          ? t(REASONS[block])
          : warning
            ? t("You can begin, but some checks need attention. See Devices above.")
            : t("In the conversation, turn on the camera, then press Start recognition when the signer is ready.")}
      </p>
        </div>
      </div>
      <Button
        variant="primary"
        size="lg"
        className="mt-4 w-full justify-center text-lg"
        disabled={block !== null}
        loading={block === 'checking'}
        onClick={onBegin}
      >
        {t("Begin conversation")}
        <ArrowRight size={20} aria-hidden="true" />
      </Button>
    </Card>
  )
}
