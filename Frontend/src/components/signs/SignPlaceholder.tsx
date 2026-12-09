import { signFilipino, signMeaning } from '../../services/signs/signCatalog'
import { t } from '../../i18n'

// Stand-in for the avatar animation of one sign, until the 3D player is
// wired up. Same footprint as the avatar view, so swapping it is local.
export default function SignPlaceholder({ label, size = 'md', active = true }: { label: string | null; size?: 'md' | 'lg'; active?: boolean }) {
  const big = size === 'lg'
  return (
    <div className="flex flex-col items-center text-center" aria-live="polite">
      <div className={`relative flex items-center justify-center rounded-full border border-border bg-white ${big ? 'h-28 w-28' : 'h-[88px] w-[88px]'}`}>
        {active && label && <span className="absolute -inset-1.5 rounded-full border-[1.5px] border-signal opacity-0 pulse-ring" />}
        <svg width={big ? 44 : 34} height={big ? 56 : 44} viewBox="0 0 34 44" fill="none" stroke="currentColor" strokeWidth="2" className="text-trust" aria-hidden="true">
          <circle cx="17" cy="8" r="6" />
          <path d="M17 14v18M6 22l11-4 11 4M9 40l8-8 8 8" />
        </svg>
      </div>
      {label ? (
        <>
          <p className={`mt-3 font-bold tracking-wide text-ink ${big ? 'text-3xl' : 'text-xl'}`}>{label.replace(/_/g, ' ')}</p>
          <p className="text-base text-text-2">
            {signMeaning(label)}{signFilipino(label) ? ` · ${signFilipino(label)}` : ''}
          </p>
          <p className="mt-1 rounded-full bg-white/70 px-2 py-0.5 text-xs text-text-2">{t("Animation coming soon")}</p>
        </>
      ) : null}
    </div>
  )
}
