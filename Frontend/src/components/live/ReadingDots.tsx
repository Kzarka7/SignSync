import { t } from '../../i18n'

// Three dots in a wave (globals.css .reading-dot): the recognizer is reading
// the signer's hands and nothing is final yet.
export default function ReadingDots() {
  return (
    <span className="inline-flex h-8 items-center gap-1.5" data-reading-dots>
      <span className="sr-only">{t('Reading a sign…')}</span>
      {[0, 1, 2].map(i => <span key={i} aria-hidden="true" className="reading-dot h-3 w-3 rounded-full bg-signal" />)}
    </span>
  )
}
