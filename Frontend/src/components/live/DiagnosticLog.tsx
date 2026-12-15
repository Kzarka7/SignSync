import { Download } from 'lucide-react'
import type { DiagnosticLine } from '../../services/liveDiagnostics'
import Button from '../shared/Button'
import { t } from '../../i18n'

// Developer mode: the recognizer's recent windows beside Statistics, newest
// first (the Recognition Lab's table). Turned on in Live settings.
export default function DiagnosticLog({ lines, running, onExport, className = '' }: { lines: DiagnosticLine[]; running: boolean
  // Saves the latest run's diagnostics (every window and frame) as the Recognition Lab's camera export.
  onExport?: () => void; className?: string }) {
  return (
    <section aria-labelledby="diagnostic-log-heading" className={`live-card flex min-h-0 flex-col overflow-hidden rounded-xl2 border border-border bg-surface ${className}`}>
      <div className="live-card-head flex min-h-[4.25rem] shrink-0 items-center justify-between gap-2 px-4 sm:px-5">
        <h2 id="diagnostic-log-heading" className="text-xl font-bold text-ink">{t("Diagnostic log")}</h2>
        {onExport && lines.length > 0 && (
          <Button size="sm" className="icon-btn" onClick={onExport} aria-label={t("Export diagnostics JSON")} title={t("Export diagnostics JSON")}>
            <Download size={16} aria-hidden="true" />
          </Button>
        )}
      </div>
      {lines.length === 0 ? (
        <p className="p-4 text-base text-text-2 sm:px-5">{running ? t("Waiting for the first prediction…") : t("Start recognition to see its decisions here.")}</p>
      ) : (
        <div tabIndex={0} role="region" aria-label={t("Recent prediction windows")} className="custom-scrollbar min-h-0 flex-1 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-sky text-text-2">
              <tr><th scope="col" className="p-2 pl-4">{t("Time")}</th><th scope="col" className="p-2">{t("Prediction")}</th><th scope="col" className="p-2 pr-4">{t("Decision")}</th></tr>
            </thead>
            <tbody>{lines.map(line => (
              <tr key={line.key} className={`border-t border-border/60 align-top${line.confirmed ? ' font-bold text-success-dark' : ''}`}>
                <td className="whitespace-nowrap p-2 pl-4 tabular-nums">{line.time}</td>
                <td className="p-2">{line.prediction}</td>
                <td className="p-2 pr-4">{line.decision}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}
