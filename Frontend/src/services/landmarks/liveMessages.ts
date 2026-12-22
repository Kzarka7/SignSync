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

// Plan F2: the stage banner while an interrupted recognition run waits to restart by itself.
export function recognitionPausedNotice(raw: unknown): string {
  const { kind } = friendlyRecognitionError(raw)
  if (kind === 'connection') return [t("Sign recognition paused: the recognition server isn't responding."), t('It restarts by itself once the backend is back.')].join(' ')
  if (kind === 'mismatch') return [t('Sign recognition paused: the server is running a different model.'), t('Restart the backend; recognition restarts by itself.')].join(' ')
  return t('Sign recognition paused after an error. It restarts by itself.')
}

// Plan F2: the stage banner for a microphone failure, in plain words. `retrying`: the mic tries again by itself.
// Engine messages come from speechRecognitionService.ts (browser) and speechEngine.ts (choice, Whisper).
export function micNotice(raw: string, retrying: boolean): string {
  const detail = raw.replace(/^Speech recognition error:\s*/i, '').trim()
  const parts =
    /not-allowed|service-not-allowed|blocked the microphone|cannot record/i.test(raw)
      ? [t('Microphone paused: the browser blocked it.'), t('Allow the microphone with the icon in the address bar.')]
    : /microphone was disconnected/i.test(raw) ? [t('Microphone paused: it was unplugged or blocked.')]
    : /audio-capture/i.test(raw) ? [t('Microphone paused: no microphone was found.'), t('Plug one in.')]
    : /server is not running|server answered|failed to fetch|networkerror|load failed/i.test(raw)
      ? [t("Microphone paused: the SignSync server isn't responding."), t('Start the backend.')]
    : /whisper|offline speech/i.test(raw)
      ? [t("Microphone paused: offline speech (Whisper) isn't available on this computer."), t('See Live settings › Speech recognition.')]
    : /network/i.test(raw) ? [t("Microphone paused: the browser's speech service needs internet, and offline speech isn't set up.")]
    : /not supported/i.test(raw) ? [t("Microphone paused: this browser can't turn speech into text. Use Chrome or Edge.")]
    : [t('Microphone paused: {detail}', { detail })]
  return [...parts, ...(retrying ? [t('It tries again by itself.')] : [])].join(' ')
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
