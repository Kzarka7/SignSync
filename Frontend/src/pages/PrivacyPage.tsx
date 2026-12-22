import { useCallback, useEffect, useState } from 'react'
import { Download, RotateCcw, Trash2 } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import Page from '../components/layout/Page'
import Card from '../components/shared/Card'
import Button from '../components/shared/Button'
import ConfirmDialog from '../components/shared/ConfirmDialog'
import { API_BASE_URL } from '../services/api/client'
import { clearCorrectionsSynced, clearSessionsSynced, CORRECTIONS_CHANGED, HISTORY_CHANGED } from '../services/historySync'
import { deleteConversationData, exportMyData, localCounts, resetPreferences, serverCounts, type StoredCounts } from '../services/privacy'
import { useAppSettings } from '../store/appSettingsStore'
import { t } from '../i18n'

type Pending = 'conversations' | 'preferences' | null

const RESET_NOTICE = 'signsync:privacy-reset-notice'

function countText(counts: StoredCounts) {
  const records = t('{sessions} sessions, {corrections} corrections', { sessions: counts.sessions, corrections: counts.corrections })
  return counts.backups === undefined ? records : `${records} · ${t('{n} backups', { n: counts.backups })}`
}

export default function PrivacyPage() {
  const developerMode = useAppSettings(s => s.developerMode)
  const [local, setLocal] = useState(() => localCounts(localStorage))
  const [server, setServer] = useState<StoredCounts | null | undefined>(undefined)
  const [pending, setPending] = useState<Pending>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(() => {
    const notice = sessionStorage.getItem(RESET_NOTICE)
    sessionStorage.removeItem(RESET_NOTICE)
    return notice ? t('Settings and learning progress were reset.') : null
  })

  const refresh = useCallback(async () => {
    setLocal(localCounts(localStorage))
    setServer(await serverCounts(API_BASE_URL, fetch))
  }, [])

  useEffect(() => {
    void refresh()
    const update = () => void refresh()
    window.addEventListener(HISTORY_CHANGED, update)
    window.addEventListener(CORRECTIONS_CHANGED, update)
    return () => {
      window.removeEventListener(HISTORY_CHANGED, update)
      window.removeEventListener(CORRECTIONS_CHANGED, update)
    }
  }, [refresh])

  // Only when both copies are known to be empty; an unreachable server may still hold data.
  const nothingStored = local.sessions === 0 && local.corrections === 0 && !!server && server.sessions === 0 && server.corrections === 0

  function download() {
    const blob = new Blob([JSON.stringify(exportMyData(localStorage), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `signsync-my-data-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function deleteConversations() {
    setBusy(true)
    const result = await deleteConversationData({
      storage: localStorage,
      clearSynced: () => { clearSessionsSynced(); clearCorrectionsSynced() },
      baseUrl: API_BASE_URL,
      fetch,
    })
    setBusy(false)
    setPending(null)
    setMessage(result.server === 'deleted'
      ? t('Conversation history and corrections were deleted from this browser and the SignSync server.')
      : t('Deleted from this browser. The SignSync server is not reachable now; its copy will be deleted the next time the app connects to it.'))
    void refresh()
  }

  function resetSettings() {
    resetPreferences(localStorage)
    sessionStorage.setItem(RESET_NOTICE, '1')
    // Settings are read once at start-up, so reload to apply the defaults.
    window.location.reload()
  }

  return (
    <Page width="narrow" className="space-y-4">
      <PageHeader title={t("Privacy and your data")}
        description={t("What SignSync keeps, where it is kept, and how to delete it.")} />

      {message && <p role="status" className="rounded-lg bg-success-light px-4 py-3 text-base font-semibold text-success-dark">{message}</p>}

      <section aria-labelledby="privacy-kept-heading">
        <Card className="space-y-3 [&_p]:max-w-[68ch] [&_ul]:max-w-[68ch]">
          <h2 id="privacy-kept-heading" className="text-xl font-bold text-ink">{t("What SignSync keeps")}</h2>
          <ul className="list-disc space-y-2 pl-5 text-base text-text-2">
            <li><span className="font-semibold text-ink">{t("Conversation history")}</span>{": "}{t("the transcript of each session (signed and spoken messages), its date, length and confidence scores.")}</li>
            <li><span className="font-semibold text-ink">{t("Sign corrections")}</span>{": "}{t("the sign the app recognized and the sign you picked instead.")}</li>
            <li><span className="font-semibold text-ink">{t("Settings and learning progress")}</span>{": "}{t("display, speech and recognition settings, and which signs you passed on the Learn page.")}</li>
          </ul>
          <p className="text-base text-text-2">{t("History and corrections are saved in this browser and copied to the SignSync server, a program running on this PC (not on the internet). Settings and learning progress stay in this browser.")}</p>
          <p className="text-base text-text-2">{t("The server makes a backup copy of its database once a day and keeps each copy for 14 days, so nothing is lost if the PC has a problem. Deleting your history below deletes the backups too.")}</p>
          <p className="text-base text-text-2">{t("SignSync does not encrypt these files itself. They are protected by the PC's Windows sign-in, and by Windows device encryption (BitLocker) when it is turned on.")}</p>
          <dl className="grid gap-2 rounded-lg bg-sky px-4 py-3 text-base sm:grid-cols-2">
            <div><dt className="font-semibold text-ink">{t("In this browser")}</dt><dd className="text-text-2">{countText(local)}</dd></div>
            <div><dt className="font-semibold text-ink">{t("On the SignSync server")}</dt>
              <dd className="text-text-2">{server === undefined ? t("Checking…") : server === null ? t("Server not reachable") : countText(server)}</dd></div>
          </dl>
        </Card>
      </section>

      <section aria-labelledby="privacy-choices-heading">
        <Card className="space-y-4 [&_p]:max-w-[68ch]">
          <h2 id="privacy-choices-heading" className="text-xl font-bold text-ink">{t("Your choices")}</h2>
          <div className="space-y-1">
            <Button type="button" onClick={download}><Download size={18} aria-hidden="true" />{t("Download my data")}</Button>
            <p className="text-base text-text-2">{t("One JSON file with your history, corrections and settings from this browser.")}</p>
          </div>
          <div className="space-y-1">
            <Button type="button" variant="danger" disabled={nothingStored} onClick={() => setPending('conversations')}><Trash2 size={18} aria-hidden="true" />{t("Delete conversation history and corrections")}</Button>
            <p className="text-base text-text-2">{nothingStored ? t("Nothing to delete: no sessions or corrections are saved.") : t("Removes every saved session and correction from this browser and the SignSync server, including its backups.")}</p>
          </div>
          <div className="space-y-1">
            <Button type="button" variant="danger" onClick={() => setPending('preferences')}><RotateCcw size={18} aria-hidden="true" />{t("Reset settings and learning progress")}</Button>
            <p className="text-base text-text-2">{t("Puts every setting back to its default and clears your Learn page progress.")}</p>
          </div>
          {developerMode && <p className="text-base text-text-2">{t("Developer: when a conversation ends, the hand and body points of its latest recognition run are saved in this browser so History can export them. The newest 20 are kept, and deleting a session deletes its points. They are not part of the data copy above.")}</p>}
          {developerMode && <p className="text-base text-text-2">{t("Developer: Dataset Collector recordings are stored separately and are not affected. Manage them in the Dataset Collector.")}</p>}
        </Card>
      </section>

      <section aria-labelledby="privacy-not-kept-heading">
        <Card className="space-y-3 [&_p]:max-w-[68ch] [&_ul]:max-w-[68ch]">
          <h2 id="privacy-not-kept-heading" className="text-xl font-bold text-ink">{t("What SignSync does not keep")}</h2>
          <ul className="list-disc space-y-2 pl-5 text-base text-text-2">
            <li>{t("Camera video is never recorded or uploaded. The browser finds hand and body points (landmarks) in each frame, and only those points are sent to the SignSync server to recognize the sign. They are not saved unless Developer mode is on.")}</li>
            <li>{t("SignSync does not record or save microphone audio.")}</li>
            <li>{t("There are no accounts, names or contact details, and no tracking or analytics.")}</li>
          </ul>
        </Card>
      </section>

      <section aria-labelledby="privacy-outside-heading">
        <Card className="space-y-3 [&_p]:max-w-[68ch] [&_ul]:max-w-[68ch]">
          <h2 id="privacy-outside-heading" className="text-xl font-bold text-ink">{t("Services outside SignSync")}</h2>
          <ul className="list-disc space-y-2 pl-5 text-base text-text-2">
            <li>{t("Speech to text uses the browser's own speech service. While the microphone is on, Chrome sends the audio to Google and Edge sends it to Microsoft to turn it into text.")}</li>
            <li>{t("Spoken replies use the voices installed in the browser. Some voices, such as Edge's online voices, send the text to Microsoft to be spoken.")}</li>
            <li>{t("The interface fonts are loaded from Google Fonts when the PC is online.")}</li>
          </ul>
        </Card>
      </section>


      {pending === 'conversations' && (
        <ConfirmDialog title={t("Delete all conversation history?")} confirmLabel={t("Delete everything")} cancelLabel={t("Cancel")}
          busy={busy} onConfirm={() => void deleteConversations()} onCancel={() => setPending(null)}>
          {t("{summary} will be permanently deleted from this browser and the SignSync server, with the server's backups. This cannot be undone.", { summary: countText(local) })}
        </ConfirmDialog>
      )}
      {pending === 'preferences' && (
        <ConfirmDialog title={t("Reset settings and learning progress?")} confirmLabel={t("Reset")} cancelLabel={t("Cancel")}
          onConfirm={resetSettings} onCancel={() => setPending(null)}>
          {t("Every setting goes back to its default and your Learn page progress is cleared. Conversation history is kept. The page will reload.")}
        </ConfirmDialog>
      )}
    </Page>
  )
}
