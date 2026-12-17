import { useCallback, useEffect, useState } from 'react'
import Button from '../shared/Button'
import { Segmented } from './LiveControls'
import { t } from '../../i18n'
import { updateSpeechOutputSettings, type SpeechEngine, type SpeechLanguage } from '../../services/speech/speechOutputSettings'
import { installOnDevice, onDeviceStatus, serverSpeechStatus, type OnDeviceStatus, type ServerSpeechStatus } from '../../services/speech/speechEngine'

// Live settings › Speech recognition (owner 2026-12-17, offline speech): where the microphone's speech becomes
// text, and whether it can work offline for the microphone's language.
export default function SpeechEngineSetting({ engine, language, row }: { engine: SpeechEngine; language: SpeechLanguage; row: string }) {
  const [browser, setBrowser] = useState<OnDeviceStatus | null>(null)
  const [server, setServer] = useState<ServerSpeechStatus | null>(null)
  const [installing, setInstalling] = useState(false)

  const check = useCallback(() => {
    let live = true
    void onDeviceStatus(language).then(status => { if (live) setBrowser(status) })
    void serverSpeechStatus().then(status => { if (live) setServer(status) })
    return () => { live = false }
  }, [language])
  useEffect(check, [check])

  async function install() {
    setInstalling(true)
    await installOnDevice(language)
    setInstalling(false)
    check()
  }

  const languageName = language === 'fil' ? t('Filipino') : t('English')
  const status = browser === null || server === null ? t('Checking offline speech…')
    : engine === 'whisper' ? (server.available ? t('Whisper is ready on this computer.') : t('Whisper is not set up on the SignSync server.'))
    : browser === 'available' ? t('Works offline: the browser has the {language} speech pack.', { language: languageName })
    : server.available ? t('Works offline: the SignSync server on this computer turns speech into text.')
    : browser === 'downloading' ? t('The browser is downloading the {language} speech pack.', { language: languageName })
    : t('Not set up for offline use yet.')

  return (
    <div className={row}>
      <div className="min-w-0">
        <p className="font-semibold text-ink">{t('Speech recognition')}</p>
        <p className="text-sm text-text-2">{engine === 'whisper'
          ? t('Whisper on this computer: works offline and the audio never leaves it.')
          : t('Online while there is internet, on this computer when there is not.')}</p>
        <p className="mt-1 text-sm text-text-2" role="status">{status}</p>
        {engine === 'auto' && browser === 'downloadable' && (
          <Button size="sm" className="mt-2" onClick={install} disabled={installing}>
            {installing ? t('Downloading…') : t('Download the {language} speech pack', { language: languageName })}
          </Button>
        )}
      </div>
      <Segmented label={t('Speech recognition')} value={engine} onChange={speechEngine => updateSpeechOutputSettings({ speechEngine })}
        options={[{ value: 'auto', label: t('Browser') }, { value: 'whisper', label: 'Whisper' }]} />
    </div>
  )
}
