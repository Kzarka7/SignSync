import { useState } from 'react'
import { Download, Trash2 } from 'lucide-react'
import Card from '../shared/Card'
import Button from '../shared/Button'
import ConfirmDialog from '../shared/ConfirmDialog'
import { correctionsExport } from '../../services/signCorrections'
import { clearCorrectionsSynced } from '../../services/historySync'
import { useSignCorrections } from '../../hooks/useSyncedList'
import { t } from '../../i18n'

// Corrections made with the pencil button on a recognized sign in Live
// Conversation. Downloaded as JSON for dataset review.
export default function SignCorrectionsSettings() {
  const corrections = useSignCorrections()
  const [confirmingClear, setConfirmingClear] = useState(false)

  function download() {
    const blob = new Blob([JSON.stringify(correctionsExport(corrections), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `signsync-sign-corrections-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const mostConfused = Object.entries(corrections.reduce<Record<string, number>>((counts, c) => {
    const pair = `${c.predictedLabel} → ${c.correctedLabel}`
    counts[pair] = (counts[pair] ?? 0) + 1
    return counts
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 3)

  return (
    <section id="sign-corrections-settings" aria-labelledby="sign-corrections-heading" tabIndex={-1}>
      <Card className="tint-card">
        <h2 id="sign-corrections-heading" className="text-lg font-semibold text-ink">{t("Sign corrections")}</h2>
        <p className="mt-1 text-base text-text-2">
          {t("When a sign is recognized wrongly in Live Conversation, use the pencil button on it to pick the right sign. Corrections are saved on this device and copied to the SignSync server when it is running.")}
        </p>
        <p className="mt-3 text-base font-semibold text-ink" role="status">
          {corrections.length === 0 ? t("No corrections yet") : (corrections.length === 1 ? t('1 correction saved') : t('{n} corrections saved', { n: corrections.length }))}
        </p>
        {mostConfused.length > 0 && (
          <ul className="mt-2 space-y-1 text-base text-text-2" aria-label={t("Most frequent corrections")}>
            {mostConfused.map(([pair, count]) => <li key={pair}><span className="font-semibold text-ink">{pair}</span> · {count}×</li>)}
          </ul>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={corrections.length === 0} onClick={download}>
            <Download size={16} aria-hidden="true" />{" "}{t("Download JSON")}
          </Button>
          <Button type="button" size="sm" variant="danger" disabled={corrections.length === 0} onClick={() => setConfirmingClear(true)}>
            <Trash2 size={16} aria-hidden="true" />{" "}{t("Delete corrections")}
          </Button>
        </div>
      </Card>
      {confirmingClear && (
        <ConfirmDialog title={t("Delete all sign corrections?")} confirmLabel={t("Delete corrections")} cancelLabel={t("Keep corrections")}
          onConfirm={() => { clearCorrectionsSynced(); setConfirmingClear(false) }} onCancel={() => setConfirmingClear(false)}>
          {corrections.length === 1
            ? t("1 correction will be permanently deleted from this device and the SignSync server. This cannot be undone.")
            : t("{n} corrections will be permanently deleted from this device and the SignSync server. This cannot be undone.", { n: corrections.length })}
        </ConfirmDialog>
      )}
    </section>
  )
}
