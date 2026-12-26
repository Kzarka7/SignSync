// Shows the 3D signing avatar, or the sign card placeholder when the 3D
// avatar is switched off (Settings -> Display), the PC has no WebGL, or the
// avatar fails to load. Callers pass onEngine to drive playback; it receives
// null whenever the 3D avatar is not available, so they fall back to timers.
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import type { AvatarEngine, AvatarView as View } from '../../services/avatar/avatarEngine'
import type { AvatarStageProps } from './AvatarStage'
import { webglAvailable } from '../../services/avatar/avatarEngine'
import { isLetterLabel, signFilipino, signMeaning } from '../../services/signs/signCatalog'
import { useAppSettings } from '../../store/appSettingsStore'
import SignPlaceholder from '../signs/SignPlaceholder'
import { t } from '../../i18n'

// If the viewer chunk itself fails to download, report an error so the card shows.
function StageUnavailable({ onStatus }: AvatarStageProps) {
  useEffect(() => { onStatus?.('error', 'viewer code failed to load') }, [onStatus])
  return <></>
}
const AvatarStage = lazy(() => import('./AvatarStage').catch(() => ({ default: StageUnavailable })))

// The Live stage is wide, so the figure has head room to grow into.
const STAGE_ZOOM = 1.15

interface AvatarViewProps {
  /** The sign shown or playing now (caption under the avatar). */
  label: string | null
  active?: boolean
  /** 'lg' (Learn) runs from edge to edge of its container; 'stage' (Live) fills it. */
  size?: 'md' | 'lg' | 'stage'
  onEngine?: (engine: AvatarEngine | null) => void
  mirror?: boolean
  view?: View
  /** Hold the resting avatar still, e.g. while sign recognition needs the GPU. */
  still?: boolean
  /** Force the sign card instead of the 3D avatar. */
  placeholder?: boolean
  /** Drawn on the dark stage backdrop (Learn): light text, sign card on its own paper. */
  onDark?: boolean
}

export default function AvatarView({ label, active = true, size = 'md', onEngine, mirror, view, still, placeholder = false, onDark = false }: AvatarViewProps) {
  const enabled = useAppSettings(s => s.avatar3d)
  const webgl = useMemo(() => webglAvailable(), [])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const use3d = enabled && webgl && status !== 'error' && !placeholder

  // Tell the caller there is no engine whenever the 3D view is not mounted.
  useEffect(() => { if (!use3d) onEngine?.(null) }, [use3d, onEngine])
  const onStatus = useCallback((s: 'loading' | 'ready' | 'error') => setStatus(s), [])

  // 'stage' fills its container (the Live page's avatar stage); the sign's
  // name is then shown by the stage caption, not under the avatar.
  const stage = size === 'stage'
  if (!use3d) {
    const card = <SignPlaceholder label={label} size={stage ? 'lg' : size} active={active} />
    // On the dark stage the sign card sits on its own paper so its text stays readable.
    return stage || onDark
      ? <div className={`flex h-full w-full items-center justify-center ${stage ? '' : 'px-4 pt-6'}`}><div className="rounded-xl2 bg-surface p-6 shadow-lg">{card}</div></div>
      : card
  }

  const big = size === 'lg'
  const loadingCard = (
    <div className={`flex h-full items-center justify-center text-base ${stage || onDark ? 'text-on-trust-soft' : 'text-text-2'}`}>{t('Loading avatar...')}</div>
  )
  return (
    <div className={`flex w-full flex-col items-center text-center ${stage ? 'h-full' : ''}`} aria-live="polite">
      <div className={`relative w-full ${stage ? 'h-full' : big ? 'h-[22rem]' : 'h-[230px] max-w-[380px]'}`}>
        <Suspense fallback={loadingCard}>
          <AvatarStage onEngine={onEngine} onStatus={onStatus} mirror={mirror} view={view} still={still} zoom={stage ? STAGE_ZOOM : 1}
            framing={big ? 'sign' : 'figure'} className={big ? 'avatar-fade' : ''}
            label={label ? t('Avatar signing {sign}', { sign: label.replace(/_/g, ' ') }) : t('Sign avatar')} />
        </Suspense>
        {status === 'loading' && <div className="pointer-events-none absolute inset-0">{loadingCard}</div>}
      </div>
      {label && !stage && (
        // On Learn the name moves up into the part where the avatar has faded out.
        <div className={big ? 'relative -mt-3 px-4' : 'mt-2'}>
          <p className={`font-bold tracking-wide ${onDark ? 'text-white' : 'text-ink'} ${big ? 'text-3xl' : 'text-xl'}`}>{label.replace(/_/g, ' ')}</p>
          <p className={`text-base ${onDark ? 'text-on-trust-soft' : 'text-text-2'}`}>
            {isLetterLabel(label) ? t('Fingerspelling') : <>{signMeaning(label)}{signFilipino(label) ? ` · ${signFilipino(label)}` : ''}</>}
          </p>
        </div>
      )}
    </div>
  )
}
