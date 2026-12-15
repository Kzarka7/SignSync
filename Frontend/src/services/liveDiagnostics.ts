import { displayActivity } from './landmarks/continuousRecognition'

// One line of Live's diagnostic log (Developer mode): what the recognizer
// predicted for a window and what it decided, as in the Recognition Lab.
export interface DiagnosticLine {
  key: string
  time: string
  prediction: string
  decision: string
  // The recognizer accepted (printed) a sign on this window.
  confirmed: boolean
}

export const DIAGNOSTIC_LOG_ROWS = 60

type Row = { endMs: number; decisionMs?: number; reason: string; emit?: boolean; prediction?: { label: string; score: number } | null }

// Newest first, at most DIAGNOSTIC_LOG_ROWS.
export function diagnosticLines(rows: readonly Row[]): DiagnosticLine[] {
  return rows.slice(-DIAGNOSTIC_LOG_ROWS).reverse().map((row, index) => {
    const at = row.decisionMs ?? row.endMs
    return {
      key: `${at}-${index}`,
      time: `${(at / 1000).toFixed(2)} s`,
      prediction: row.prediction ? `${displayActivity(row.prediction.label)} ${(row.prediction.score * 100).toFixed(1)}%` : '—',
      decision: row.reason.replace(/_/g, ' '),
      confirmed: row.emit === true,
    }
  })
}
