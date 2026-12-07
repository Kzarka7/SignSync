import { useState } from 'react'
import { useAppSettings } from '../store/appSettingsStore'
import PageHeader from '../components/layout/PageHeader'
import Card from '../components/shared/Card'
import SettingsNav from '../components/settings/SettingsNav'
import SettingRow from '../components/settings/SettingRow'
import Toggle from '../components/settings/Toggle'
import SpeechOutputSettings from '../components/settings/SpeechOutputSettings'
import SignCorrectionsSettings from '../components/settings/SignCorrectionsSettings'
import { DEFAULT_RECOGNITION_SETTINGS, getRecognitionSettings, RECOGNITION_SETTING_LIMITS, updateRecognitionSettings } from '../services/recognitionSettings'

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
    <div>
      <PageHeader title="Settings" description="Tune how SignSync looks, sounds, and responds to you." />
      <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)]">
        <SettingsNav onSelect={id => {
          const section = document.getElementById(id)
          section?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          section?.focus({ preventScroll: true })
        }} />
        <div className="min-w-0 space-y-4">
          <section id="recognition-settings" aria-labelledby="recognition-settings-heading" tabIndex={-1}>
            <Card className="space-y-4">
              <div>
                <h2 id="recognition-settings-heading" className="text-lg font-semibold text-ink">Recognition</h2>
                <p className="text-sm text-text-2">Applies to Recognition Lab and Live Conversation when you start a new run.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block min-w-0 space-y-1 text-sm">
                  <span className="flex flex-wrap justify-between gap-x-2 font-semibold">
                    <span>Minimum confidence</span>
                    <span className="inline-flex items-center gap-2 tabular-nums">
                      {recognition.minimumConfidence === DEFAULT_RECOGNITION_SETTINGS.minimumConfidence && <span className="text-xs font-normal text-text-2">Default</span>}
                      {recognition.minimumConfidence}%
                    </span>
                  </span>
                  <input type="range" {...RECOGNITION_SETTING_LIMITS.minimumConfidence}
                    aria-label="Minimum confidence" aria-valuetext={`${recognition.minimumConfidence} percent`}
                    aria-describedby="recognition-confidence-help" className="block w-full accent-signal"
                    value={recognition.minimumConfidence}
                    onChange={event => setRecognition(updateRecognitionSettings({ minimumConfidence: event.currentTarget.valueAsNumber }))} />
                  <span id="recognition-confidence-help" className="block text-xs text-text-2">Each model’s own acceptance rules also apply.</span>
                </label>
                <div className="min-w-0 space-y-1 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 font-semibold">
                    <label htmlFor="recognition-speed-slider">Acceptance speed</label>
                    <span className="inline-flex items-center gap-2 tabular-nums">
                      {recognition.acceptanceMs === DEFAULT_RECOGNITION_SETTINGS.acceptanceMs && <span className="text-xs font-normal text-text-2">Default</span>}
                      <input type="number" {...RECOGNITION_SETTING_LIMITS.acceptanceMs}
                        aria-label="Acceptance speed in milliseconds"
                        aria-describedby="recognition-speed-help"
                        className="w-20 rounded border bg-transparent px-2 py-1 text-right"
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
                  <input id="recognition-speed-slider" type="range" {...RECOGNITION_SETTING_LIMITS.acceptanceMs}
                    aria-valuetext={`${recognition.acceptanceMs} milliseconds`}
                    aria-describedby="recognition-speed-help" className="block w-full accent-signal"
                    value={recognition.acceptanceMs}
                    onChange={event => commitAcceptanceSpeed(event.currentTarget.valueAsNumber)} />
                  <span id="recognition-speed-help" className="block text-xs text-text-2">{RECOGNITION_SETTING_LIMITS.acceptanceMs.min}–{RECOGNITION_SETTING_LIMITS.acceptanceMs.max} ms. Lower values require a shorter span of agreeing predictions.</span>
                </div>
              </div>
            </Card>
          </section>
          <SignCorrectionsSettings />
          <SpeechOutputSettings />
          <section id="display-settings" aria-labelledby="display-settings-heading" tabIndex={-1}>
            <Card>
              <h2 id="display-settings-heading" className="text-lg font-semibold text-ink">Display</h2>
              <SettingRow
                label="High contrast"
                description="Darker text and borders across the app."
                control={<Toggle label="High contrast" checked={preferences.highContrast} onChange={(v) => preferences.update({ highContrast: v })} />}
              />
              <SettingRow
                label="Large text"
                description="Makes text larger across the app."
                control={<Toggle label="Large text" checked={preferences.largeText} onChange={(v) => preferences.update({ largeText: v })} />}
              />
            </Card>
          </section>
          <section id="developer-settings" aria-labelledby="developer-settings-heading" tabIndex={-1}>
            <Card>
              <h2 id="developer-settings-heading" className="text-lg font-semibold text-ink">Developer</h2>
              <SettingRow
                label="Developer mode"
                description="Shows Recognition Lab and Dataset Collector in the sidebar."
                control={<Toggle label="Developer mode" checked={preferences.developerMode} onChange={(v) => preferences.update({ developerMode: v })} />}
              />
            </Card>
          </section>
        </div>
      </div>
    </div>
  )
}
