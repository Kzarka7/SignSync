import { useEffect, useState } from 'react'
import { Volume2 } from 'lucide-react'
import Card from '../shared/Card'
import Button from '../shared/Button'
import Dropdown from '../shared/Dropdown'
import SettingRow from './SettingRow'
import Toggle from './Toggle'
import { getSpeechSynthesisService } from '../../services/speech/speechSynthesisService'
import { serverSpeechStatus, type ServerSpeechStatus } from '../../services/speech/speechEngine'
import { pickVoice, SPEECH_LANG_TAGS, voicesForLanguage } from '../../services/speech/speechVoices'
import {
  getSpeechOutputSettings, SPEECH_LANGUAGES, SpeechLanguage,
  subscribeSpeechOutputSettings, updateSpeechOutputSettings, voiceSettingKey,
} from '../../services/speech/speechOutputSettings'
import { t } from '../../i18n'

const AUTO_VOICE = '__auto__'
const SAMPLE_TEXT: Record<SpeechLanguage, string> = {
  en: 'Hello. Thank you.',
  fil: 'Kumusta. Salamat.',
}

// Sign -> speech preferences. Saved in this browser, because which voices
// exist depends on the browser (Edge ships Filipino voices, Chrome does not).
export default function SpeechOutputSettings() {
  const service = getSpeechSynthesisService()
  const [settings, setSettings] = useState(getSpeechOutputSettings)
  const [voices, setVoices] = useState(() => service.getVoices())

  useEffect(() => subscribeSpeechOutputSettings(setSettings), [])
  useEffect(() => {
    const refresh = () => setVoices(service.getVoices())
    refresh()
    return service.onVoicesChanged(refresh)
  }, [service])
  useEffect(() => () => service.cancel(), [service])

  const whisper = settings.speechEngine === 'whisper'
  const [server, setServer] = useState<ServerSpeechStatus | null>(null)
  useEffect(() => {
    if (!whisper) return
    let live = true
    void serverSpeechStatus().then(status => { if (live) setServer(status) })
    return () => { live = false }
  }, [whisper])

  const language = settings.language
  const key = voiceSettingKey(language)
  const matching = voicesForLanguage(voices, language)
  const automatic = pickVoice(voices, language, null)
  const supported = service.isSupported()
  const languageLabel = SPEECH_LANGUAGES.find((l) => l.value === language)?.label ?? language

  function test() {
    const voice = pickVoice(service.getVoices(), language, settings[key])
    service.speak(SAMPLE_TEXT[language], {
      lang: voice?.lang ?? SPEECH_LANG_TAGS[language], voiceUri: voice?.uri ?? null, rate: settings.rate,
    })
  }

  return (
    <section id="speech-output-settings" aria-labelledby="speech-output-heading" tabIndex={-1}>
      <Card className="tint-card">
        <div>
          <h2 id="speech-output-heading" className="text-xl font-bold text-ink">{t("Speech output")}</h2>
          <p className="text-base text-text-2">{t("How SignSync reads signed messages aloud in Live Conversation.")}</p>
        </div>
        <SettingRow
          label={t("Read signed messages aloud")}
          description={t("Speaks each signed sentence after a short pause, and each fingerspelled word when sent.")}
          control={<Toggle label={t("Read signed messages aloud")} checked={settings.autoSpeak} onChange={(v) => setSettings(updateSpeechOutputSettings({ autoSpeak: v }))} />}
        />
        <SettingRow
          label={t("Spoken language")}
          description={t("Language signed messages are spoken in. English is the default.")}
          control={
            <Dropdown
              ariaLabel="Spoken language"
              value={language}
              onChange={(v) => setSettings(updateSpeechOutputSettings({ language: v }))}
              options={SPEECH_LANGUAGES.map((l) => ({ label: l.label, value: l.value }))}
            />
          }
        />
        <SettingRow
          label={t('{language} voice', { language: t(languageLabel) })}
          description={
            !supported ? t("Text-to-speech is not supported in this browser.")
              : matching.length ? (matching.length === 1 ? t('1 {language} voice in this browser.', { language: t(languageLabel) }) : t('{n} {language} voices in this browser.', { n: matching.length, language: t(languageLabel) }))
              : t('No {language} voice in this browser; the default voice is used. Edge includes Filipino voices.', { language: t(languageLabel) })
          }
          control={
            <Dropdown
              ariaLabel={t('{language} voice', { language: t(languageLabel) })}
              disabled={!matching.length}
              value={settings[key] && matching.some((v) => v.uri === settings[key]) ? settings[key]! : AUTO_VOICE}
              onChange={(v) => setSettings(updateSpeechOutputSettings({ [key]: v === AUTO_VOICE ? null : v }))}
              options={[
                { label: automatic ? t('Automatic ({voice})', { voice: automatic.name }) : 'Automatic', value: AUTO_VOICE },
                ...matching.map((v) => ({ label: v.name, value: v.uri })),
              ]}
            />
          }
        />
        {/* Speaking rate moved to the speed toggle on Live; the stored rate still applies. */}
        <SettingRow
          label={t("Microphone language")}
          description={t("Language the hearing person speaks in, for speech to sign. Also on the microphone button in Live Conversation.")}
          control={
            <Dropdown
              ariaLabel={t("Microphone language")}
              value={settings.inputLanguage}
              onChange={(v) => setSettings(updateSpeechOutputSettings({ inputLanguage: v }))}
              options={SPEECH_LANGUAGES.map((l) => ({ label: t(l.label), value: l.value }))}
            />
          }
        />
        <SettingRow
          label={t('Use Whisper for speech to text')}
          description={!whisper ? t("Off: the browser's speech recognition, online while there is internet.")
            : server === null ? t('Checking Whisper…')
            : server.available ? t('On: Whisper on this computer turns speech into text. Works offline; the audio never leaves it.')
            : t('On, but Whisper is not set up on the SignSync server. Run scripts/install-offline-speech.ps1.')}
          control={<Toggle label={t('Use Whisper for speech to text')} checked={whisper}
            onChange={(v) => setSettings(updateSpeechOutputSettings({ speechEngine: v ? 'whisper' : 'auto' }))} />}
        />
        <div className="pt-4">
          <Button type="button" size="sm" onClick={test} disabled={!supported}>
            <Volume2 size={16} />{" "}{t("Test voice")}
          </Button>
        </div>
      </Card>
    </section>
  )
}
