import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { useAppSettings } from '../store/appSettingsStore'
import { AVATAR_SPEED_OPTIONS } from '../services/appPreferences'
import Dropdown from '../components/shared/Dropdown'
import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import Card from '../components/shared/Card'
import SettingsNav from '../components/settings/SettingsNav'
import SettingRow from '../components/settings/SettingRow'
import Toggle from '../components/settings/Toggle'
import SpeechOutputSettings from '../components/settings/SpeechOutputSettings'
import SignCorrectionsSettings from '../components/settings/SignCorrectionsSettings'
import { DEFAULT_RECOGNITION_SETTINGS, getRecognitionSettings, RECOGNITION_SETTING_LIMITS, updateRecognitionSettings } from '../services/recognitionSettings'
import { scrollBehavior } from '../utils/scrollBehavior'
import { t } from '../i18n'

export default function SettingsPage() {
  const preferences = useAppSettings()
  const [recognition, setRecognition] = useState(getRecognitionSettings)
  const [acceptanceDraft, setAcceptanceDraft] = useState<string | null>(null)

  function commitAcceptanceSpeed(value: number) {
    const { min, max } = RECOGNITION_SETTING_LIMITS.acceptanceMs
    if (Number.isInteger(value) && value >= min && value <= max) {
      setRecognition(updateRecognitionSettings({ acceptanceMs: value }))
    }
    setAcceptanceDraft(null)
  }

  return (
    <Page>
      <PageHeader title={t("Settings")} description={t("Tune how SignSync looks, sounds, and responds to you.")} />
      <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)]">
        <SettingsNav onSelect={id => {
          const section = document.getElementById(id)
          section?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' })
          section?.focus({ preventScroll: true })
        }} />
        <div className="min-w-0 space-y-4">
          <section id="display-settings" aria-labelledby="display-settings-heading" tabIndex={-1}>
            <Card className="tint-card">
              <h2 id="display-settings-heading" className="text-xl font-bold text-ink">{t("Display")}</h2>
              <SettingRow
                label={t("Interface language")}
                description={t("Menus, Live Conversation, Session Setup, Summary, Learn and Settings. Developer tools stay in English.")}
                control={<Dropdown value={preferences.language} onChange={(v) => preferences.update({ language: v })}
                  options={[{ label: 'English', value: 'en' as const }, { label: 'Filipino', value: 'fil' as const }]} />}
              />
              <SettingRow
                label={t("High contrast")}
                description={t("Darker text and borders across the app.")}
                control={<Toggle label={t("High contrast")} checked={preferences.highContrast} onChange={(v) => preferences.update({ highContrast: v })} />}
              />
              <SettingRow
                label={t("Large text")}
                description={t("Makes text larger across the app.")}
                control={<Toggle label={t("Large text")} checked={preferences.largeText} onChange={(v) => preferences.update({ largeText: v })} />}
              />
              <SettingRow
                label={t("3D avatar")}
                description={t("Shows the signing avatar in 3D on Live and Learn. Turn it off on a slow computer to show sign cards instead.")}
                control={<Toggle label={t("3D avatar")} checked={preferences.avatar3d} onChange={(v) => preferences.update({ avatar3d: v })} />}
              />
              <SettingRow
                label={t("Avatar speed")}
                description={t("The speed the avatar starts at on Live. You can still change it there.")}
                control={<Dropdown value={preferences.avatarSpeed} onChange={(v) => preferences.update({ avatarSpeed: v })} ariaLabel={t("Avatar speed")}
                  options={AVATAR_SPEED_OPTIONS.map(s => ({ label: `${s}x`, value: s }))} />}
              />
              <SettingRow
                label={t("On-screen keyboard")}
                description={t("A phone-style keyboard for touch screens. Automatic opens it when a text box is tapped with a finger. Live Conversation keeps its own input.")}
                control={<Dropdown value={preferences.touchKeyboard} onChange={(v) => preferences.update({ touchKeyboard: v })} ariaLabel={t("On-screen keyboard")}
                  options={[{ label: t("Automatic"), value: 'auto' as const }, { label: t("Always"), value: 'always' as const }, { label: t("Off"), value: 'off' as const }]} />}
              />
            </Card>
          </section>
          <SpeechOutputSettings />
          <section id="recognition-settings" aria-labelledby="recognition-settings-heading" tabIndex={-1}>
            <Card className="tint-card space-y-4">
              <div>
                <h2 id="recognition-settings-heading" className="text-xl font-bold text-ink">{t("Recognition")}</h2>
                <p className="text-base text-text-2">{t("Applies to Recognition Lab and Live Conversation when you start a new run.")}</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block min-w-0 space-y-1 text-base">
                  {/* Same 44 px header row as Acceptance speed (which holds a number box), so the two sliders line up. */}
                  <span className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 font-semibold">
                    <span>{t("Minimum confidence")}</span>
                    <span className="inline-flex items-center gap-2 tabular-nums">
                      {recognition.minimumConfidence === DEFAULT_RECOGNITION_SETTINGS.minimumConfidence && <span className="text-sm font-normal text-text-2">{t("Default")}</span>}
                      {recognition.minimumConfidence}%
                    </span>
                  </span>
                  <input type="range" {...RECOGNITION_SETTING_LIMITS.minimumConfidence}
                    aria-label={t("Minimum confidence")} aria-valuetext={t('{n} percent', { n: recognition.minimumConfidence })}
                    aria-describedby="recognition-confidence-help" className="block w-full accent-signal"
                    value={recognition.minimumConfidence}
                    onChange={event => setRecognition(updateRecognitionSettings({ minimumConfidence: event.currentTarget.valueAsNumber }))} />
                  <span id="recognition-confidence-help" className="block text-sm text-text-2">{t("Each model’s own acceptance rules also apply.")}</span>
                </label>
                <div className="min-w-0 space-y-1 text-base">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 font-semibold">
                    <label htmlFor="recognition-speed-slider">{t("Acceptance speed")}</label>
                    <span className="inline-flex items-center gap-2 tabular-nums">
                      {recognition.acceptanceMs === DEFAULT_RECOGNITION_SETTINGS.acceptanceMs && <span className="text-sm font-normal text-text-2">{t("Default")}</span>}
                      <input type="number" {...RECOGNITION_SETTING_LIMITS.acceptanceMs}
                        aria-label={t("Acceptance speed in milliseconds")}
                        aria-describedby="recognition-speed-help"
                        className="min-h-11 w-24 rounded-lg border border-border bg-white px-2 text-right"
                        value={acceptanceDraft ?? recognition.acceptanceMs}
                        onChange={event => setAcceptanceDraft(event.currentTarget.value)}
                        onBlur={event => commitAcceptanceSpeed(event.currentTarget.valueAsNumber)}
                        onKeyDown={event => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            event.currentTarget.blur()
                          }
                        }} />
                      <span aria-hidden="true">ms</span>
                    </span>
                  </div>
                  {/* The slider moves 10 ms at a time; its first stop is 1 ms (the minimum). The number box takes any value. */}
                  <input id="recognition-speed-slider" type="range" min={0} max={RECOGNITION_SETTING_LIMITS.acceptanceMs.max} step={10}
                    aria-valuetext={t('{n} milliseconds', { n: recognition.acceptanceMs })}
                    aria-describedby="recognition-speed-help" className="block w-full accent-signal"
                    value={recognition.acceptanceMs}
                    onChange={event => commitAcceptanceSpeed(Math.max(RECOGNITION_SETTING_LIMITS.acceptanceMs.min, event.currentTarget.valueAsNumber))} />
                  <span id="recognition-speed-help" className="block text-sm text-text-2">{RECOGNITION_SETTING_LIMITS.acceptanceMs.min}–{RECOGNITION_SETTING_LIMITS.acceptanceMs.max}{" "}{t("ms. Lower values require a shorter span of agreeing predictions.")}</span>
                </div>
              </div>
            </Card>
          </section>
          <SignCorrectionsSettings />
          <section id="privacy-settings" aria-labelledby="privacy-settings-heading" tabIndex={-1}>
            <Card className="tint-card">
              <h2 id="privacy-settings-heading" className="text-xl font-bold text-ink">{t("Privacy and your data")}</h2>
              <p className="mt-1 text-base text-text-2">{t("See what SignSync keeps, download a copy, or delete your history, corrections and settings.")}</p>
              <Link to="/privacy" className="mt-3 inline-flex items-center gap-2 rounded-lg border border-signal bg-signal-light px-3 py-2 text-base font-semibold text-signal">
                <ShieldCheck size={16} aria-hidden="true" />{t("Open Privacy and your data")}
              </Link>
            </Card>
          </section>
          <section id="developer-settings" aria-labelledby="developer-settings-heading" tabIndex={-1}>
            <Card className="tint-card">
              <h2 id="developer-settings-heading" className="text-xl font-bold text-ink">{t("Developer")}</h2>
              <SettingRow
                label={t("Developer mode")}
                description={t("Shows Recognition Lab, Dataset Collector and Live test run in the sidebar.")}
                control={<Toggle label={t("Developer mode")} checked={preferences.developerMode} onChange={(v) => preferences.update({ developerMode: v })} />}
              />
            </Card>
          </section>
        </div>
      </div>
    </Page>
  )
}
