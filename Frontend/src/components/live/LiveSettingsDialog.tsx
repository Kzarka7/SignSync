import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Volume2, VolumeX, X } from 'lucide-react'
import type { SpeechSynthesisState } from '../../hooks/useSpeechSynthesis'
import type { AvatarSpeedSetting } from '../../services/appPreferences'
import { AVATAR_SPEEDS } from '../../hooks/useAvatarRenderer'
import { AUTO_SEND_DELAYS, SPEECH_LANGUAGES, SPEECH_RATES, updateSpeechOutputSettings, type SpeechLanguage } from '../../services/speech/speechOutputSettings'
import { Segmented, speedOptions } from './LiveControls'
import Button from '../shared/Button'
import Toggle from '../settings/Toggle'
import SpeechEngineSetting from './SpeechEngineSetting'
import RecognitionSettingsFields from '../settings/RecognitionSettingsFields'
import { t } from '../../i18n'
import { updateLiveCameraSettings } from '../../services/liveCameraSettings'
import { useLiveCameraSettings } from '../../hooks/useLiveCameraSettings'

// Live's settings, in one centred overlay opened from the topbar, so the
// stage cards keep only the controls used mid-conversation (camera,
// recognition, replay, microphone, send). One language serves both sides:
// the microphone listens in it, quick phrases show in it and messages are
// read aloud in it.
export default function LiveSettingsDialog({ synthesis, language, onLanguage, languageLocked, avatarSpeed, onAvatarSpeed, onClose, developerMode = false, diagnostics = false, onDiagnostics, recognitionActive = false }: {
  // Recognition is running or starting: camera settings can't change until it stops (as in the Recognition Lab).
  recognitionActive?: boolean
  // Developer mode only: the diagnostic log beside Statistics (off by default).
  developerMode?: boolean
  diagnostics?: boolean
  onDiagnostics?: (on: boolean) => void
  synthesis: SpeechSynthesisState
  language: SpeechLanguage
  onLanguage: (language: SpeechLanguage) => void
  // The microphone is listening: its language can't change mid-sentence.
  languageLocked: boolean
  avatarSpeed: AvatarSpeedSetting
  onAvatarSpeed: (speed: AvatarSpeedSetting) => void
  onClose: () => void
}) {
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // Focus starts on Close, Tab stays inside, Escape closes, focus goes back (as ConfirmDialog).
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    close.current?.focus()
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current() }
      if (event.key !== 'Tab') return
      const controls = panel.current?.querySelectorAll<HTMLElement>('button:not([disabled])')
      if (!controls?.length) return
      const first = controls[0], last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', keyboard)
    return () => { document.removeEventListener('keydown', keyboard); previous?.focus() }
  }, [])

  const { settings, supported } = synthesis
  const camera = useLiveCameraSettings()
  const aloud = settings.autoSpeak
  const row = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3'
  return createPortal(
    <div className="dialog-overlay-in live-page fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4" role="presentation"
      onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}
        className="dialog-panel-in custom-scrollbar max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto rounded-xl2 border border-border bg-surface p-5 shadow-2xl sm:p-6">
        <div className="flex items-center gap-3">
          <h2 id={`${id}-title`} className="text-xl font-bold text-ink">{t("Live settings")}</h2>
          <button ref={close} type="button" onClick={onClose} aria-label={t("Close")} title={t("Close")}
            className="icon-btn -mr-2 ml-auto inline-flex items-center justify-center rounded-lg text-text-2 transition-colors duration-150 hover:bg-sky">
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <div className="mt-2 divide-y divide-border">
          <div className={row}>
            <div className="min-w-0">
              <p className="font-semibold text-ink">{t("Language")}</p>
              <p className="text-sm text-text-2">{languageLocked
                ? t("Stop the microphone to change the language.")
                : t("Both sides: the microphone, quick phrases and reading aloud.")}</p>
            </div>
            <Segmented label={t("Language")} value={language} onChange={onLanguage} disabled={languageLocked}
              options={SPEECH_LANGUAGES.map(option => ({ value: option.value, label: option.short, title: t(option.label) }))} />
          </div>
          <div className={row}>
            <div className="min-w-0">
              <p className="font-semibold text-ink">{t("Read messages aloud")}</p>
              <p className="text-sm text-text-2">{t("Signed sentences, speech, typed replies and quick phrases.")}</p>
            </div>
            <button type="button" role="switch" aria-checked={aloud} disabled={!supported}
              onClick={() => synthesis.setAutoSpeak(!aloud)}
              aria-label={t("Read messages aloud")} title={aloud ? t("Reading messages aloud") : t("Messages not read aloud")}
              className={`icon-btn inline-flex items-center justify-center rounded-lg border transition-colors duration-150 disabled:opacity-55 ${aloud ? 'border-signal bg-signal-light text-signal' : 'border-border bg-surface text-text-2 enabled:hover:bg-sky'}`}>
              {aloud ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
            </button>
          </div>
          <div className={row}>
            <p className="font-semibold text-ink">{t("Read-aloud speed")}</p>
            <Segmented label={t("Read-aloud speed")} options={speedOptions(SPEECH_RATES)} value={settings.rate}
              onChange={synthesis.setRate} disabled={!supported} />
          </div>
          <div className={row}>
            <p className="font-semibold text-ink">{t("Avatar speed")}</p>
            <Segmented label={t("Avatar speed")} options={speedOptions(AVATAR_SPEEDS)} value={avatarSpeed} onChange={onAvatarSpeed} />
          </div>
          <div className={row}>
            <div className="min-w-0">
              <p className="font-semibold text-ink">{t("Auto-send speech")}</p>
              <p className="text-sm text-text-2">{t("Sends what the microphone heard after this long without new words, then turns the microphone off.")}</p>
            </div>
            <Segmented label={t("Auto-send speech")} value={settings.autoSendMs} onChange={autoSendMs => updateSpeechOutputSettings({ autoSendMs })}
              options={AUTO_SEND_DELAYS.map(ms => ({ value: ms, label: ms ? `${ms / 1000} s` : t("Off") }))} />
          </div>
          <SpeechEngineSetting engine={settings.speechEngine} language={settings.inputLanguage} row={row} />
          <div className="py-3">
            <p className="font-semibold text-ink">{t("Recognition")}</p>
            <p className="mb-2 text-sm text-text-2">{t("Applies when recognition next starts.")}</p>
            <RecognitionSettingsFields idPrefix="live-recognition" numberInput={false} />
          </div>
          <div className={row}>
            <div className="min-w-0">
              <p className="font-semibold text-ink">{t("Mirror camera")}</p>
              <p className="text-sm text-text-2">{t("Shows the camera picture flipped, like a mirror. Recognition is not affected.")}</p>
            </div>
            <Toggle checked={camera.mirror} onChange={mirror => updateLiveCameraSettings({ mirror })} label={t("Mirror camera")} />
          </div>
          <div className={row}>
            <div className="min-w-0">
              <p className="font-semibold text-ink">{t("Left-handed signer")}</p>
              <p className="text-sm text-text-2">{t("For a signer whose main hand is the left. Recognition reads the signing mirrored; the picture does not change.")}</p>
            </div>
            <Toggle checked={camera.leftHanded} onChange={leftHanded => updateLiveCameraSettings({ leftHanded })} label={t("Left-handed signer")} />
          </div>
          <div className={row}>
            <div className="min-w-0">
              <p className="font-semibold text-ink">{t("Detection distance")}</p>
              <p className="text-sm text-text-2">{t("People further away than this are ignored. Distances are approximate.")}</p>
            </div>
            <Segmented label={t("Detection distance")} value={camera.maxDistance} onChange={maxDistance => updateLiveCameraSettings({ maxDistance })}
              options={[{ value: 'near', label: '1.5 m' }, { value: 'normal', label: '2 m' }, { value: 'far', label: '3 m' }, { value: 'off', label: t('No limit') }]} />
          </div>
          <div className={row}>
            <div className="min-w-0">
              <p className="font-semibold text-ink">{t("Landmark mode")}</p>
              <p className="text-sm text-text-2">{recognitionActive ? t("Stop recognition to change this.")
                : camera.landmarkMode === 'both' ? t("Hands and body are tracked.")
                : t("Sign recognition needs Hands + pose.")}</p>
            </div>
            <Segmented label={t("Landmark mode")} value={camera.landmarkMode} disabled={recognitionActive}
              onChange={landmarkMode => updateLiveCameraSettings({ landmarkMode })}
              options={[{ value: 'both' as const, label: t("Hands + pose") }, { value: 'hands' as const, label: t("Hands only") },
                { value: 'pose' as const, label: t("Pose only") }]} />
          </div>
          <div className={row}>
            <div className="min-w-0">
              <p className="font-semibold text-ink">{t("Hand model processor")}</p>
              <p className="text-sm text-text-2">{recognitionActive ? t("Stop recognition to change this.")
                : t("Use CPU if hand tracking fails on this computer.")}</p>
            </div>
            <Segmented label={t("Hand model processor")} value={camera.handDelegate}
              disabled={recognitionActive || camera.landmarkMode === 'pose'}
              onChange={handDelegate => updateLiveCameraSettings({ handDelegate })}
              options={[{ value: 'GPU' as const, label: 'GPU' }, { value: 'CPU' as const, label: 'CPU' }]} />
          </div>
          {developerMode && onDiagnostics && (
            <div className={row}>
              <div className="min-w-0">
                <p className="font-semibold text-ink">{t("Diagnostic log")}</p>
                <p className="text-sm text-text-2">{t("Developer mode: each prediction and decision, beside Statistics.")}</p>
              </div>
              <Toggle checked={diagnostics} onChange={onDiagnostics} label={t("Diagnostic log")} />
            </div>
          )}
        </div>
        <Button size="lg" variant="primary" onClick={onClose} className="mt-4 w-full justify-center">{t("Done")}</Button>
      </div>
    </div>,
    document.body,
  )
}
