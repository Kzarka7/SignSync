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
import RecognitionSettingsFields from '../components/settings/RecognitionSettingsFields'
import { scrollBehavior } from '../utils/scrollBehavior'
import { t } from '../i18n'

export default function SettingsPage() {
  const preferences = useAppSettings()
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
                description={t("A phone-style keyboard for touch screens, on every page. Automatic opens it when a text box is tapped with a finger.")}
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
              <RecognitionSettingsFields />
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
