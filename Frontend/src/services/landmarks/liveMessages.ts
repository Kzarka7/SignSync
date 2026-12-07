import { t } from '../../i18n'

// Plain-language text for Live Conversation. The Recognition Lab keeps the
// raw diagnostic statuses and errors; Live shows these instead.

export type LiveErrorKind = 'connection' | 'mismatch' | 'interrupted' | 'other'

export interface LiveError {
  kind: LiveErrorKind
  message: string
  // The original text, for a tooltip or the console.
  detail: string
}

export function friendlyRecognitionError(raw: unknown): LiveError {
  const detail = String(raw ?? '').replace(/^Error:\s*/, '').trim()
  if (/mismatch|unverified recognizer/i.test(detail)) {
    return { kind: 'mismatch', detail,
      message: t('The recognition server is running a different model. Restart the backend, then press Try again.') }
  }
  if (/timed out|disconnect|closed|not connected|cannot reach|could not send|not ready|websocket|failed to fetch|network/i.test(detail)) {
    return { kind: 'connection', detail,
      message: t('Lost connection to the recognition server. Check that the backend is running, then press Try again.') }
  }
  if (/interrupted|inference error/i.test(detail)) {
    return { kind: 'interrupted', detail, message: t('Recognition stopped unexpectedly. Press Try again to continue.') }
  }
  return { kind: 'other', detail, message: detail ? t('Recognition stopped: {detail}', { detail }) : t('Recognition stopped. Press Try again to continue.') }
}

// Status line under "Live sign recognition". Sign labels pass through.
export function friendlyLiveStatus(status: string): string {
  const value = status.trim()
  if (/^UNCERTAIN$/i.test(value)) return t('Not sure what that was. Please sign it again.')
  if (/^(IDLE|IDLE MOVEMENT|REST)$/i.test(value)) return t('Ready. Start signing.')
  if (/^Tracking interrupted$/i.test(value)) return t('Hands left the camera view.')
  if (/^Observing$/i.test(value)) return t('Watching for signs…')
  const preview = /^PREVIEW · (.+)$/.exec(value)
  if (preview) return t('Seeing {sign}…', { sign: preview[1] })
  const confirmed = /^CONFIRMED · (.+)$/.exec(value)
  if (confirmed) return t('Recognized {sign}', { sign: confirmed[1] })
  return t(value)
}

// Backend health URL: the API base without its /api suffix, plus /health.
export function healthUrl(apiBaseUrl: string): string {
  return apiBaseUrl.replace(/\/+$/, '').replace(/\/api$/, '') + '/health'
}
