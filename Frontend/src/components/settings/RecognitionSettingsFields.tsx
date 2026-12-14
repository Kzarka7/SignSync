import { useState } from 'react'
import { DEFAULT_RECOGNITION_SETTINGS, getRecognitionSettings, RECOGNITION_SETTING_LIMITS, updateRecognitionSettings } from '../../services/recognitionSettings'
import { t } from '../../i18n'

// Minimum confidence and acceptance speed: in Settings > Recognition and in
// Live settings (one component, one stored setting). A change applies when
// recognition next starts.
// numberInput: Settings also has a number box for exact values; Live settings shows the value as text.
export default function RecognitionSettingsFields({ idPrefix = 'recognition', numberInput = true }: { idPrefix?: string; numberInput?: boolean }) {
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
          aria-describedby={`${idPrefix}-confidence-help`} className="block w-full accent-signal"
          value={recognition.minimumConfidence}
          onChange={event => setRecognition(updateRecognitionSettings({ minimumConfidence: event.currentTarget.valueAsNumber }))} />
        <span id={`${idPrefix}-confidence-help`} className="block text-sm text-text-2">{t("Each model’s own acceptance rules also apply.")}</span>
      </label>
      <div className="min-w-0 space-y-1 text-base">
        <div className="flex flex-wrap items-center justify-between gap-x-2 font-semibold">
          <label htmlFor={`${idPrefix}-speed-slider`}>{t("Acceptance speed")}</label>
          <span className="inline-flex items-center gap-2 tabular-nums">
            {recognition.acceptanceMs === DEFAULT_RECOGNITION_SETTINGS.acceptanceMs && <span className="text-sm font-normal text-text-2">{t("Default")}</span>}
            {numberInput ? <><input type="number" {...RECOGNITION_SETTING_LIMITS.acceptanceMs}
              aria-label={t("Acceptance speed in milliseconds")}
              aria-describedby={`${idPrefix}-speed-help`}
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
            <span aria-hidden="true">ms</span></> : <span className="inline-flex min-h-11 items-center">{recognition.acceptanceMs} ms</span>}
          </span>
        </div>
        {/* The slider moves 10 ms at a time; its first stop is 1 ms (the minimum). The number box takes any value. */}
        <input id={`${idPrefix}-speed-slider`} aria-label={t("Acceptance speed")} type="range" min={0} max={RECOGNITION_SETTING_LIMITS.acceptanceMs.max} step={10}
          aria-valuetext={t('{n} milliseconds', { n: recognition.acceptanceMs })}
          aria-describedby={`${idPrefix}-speed-help`} className="block w-full accent-signal"
          value={recognition.acceptanceMs}
          onChange={event => commitAcceptanceSpeed(Math.max(RECOGNITION_SETTING_LIMITS.acceptanceMs.min, event.currentTarget.valueAsNumber))} />
        <span id={`${idPrefix}-speed-help`} className="block text-sm text-text-2">{RECOGNITION_SETTING_LIMITS.acceptanceMs.min}–{RECOGNITION_SETTING_LIMITS.acceptanceMs.max}{" "}{t("ms. Lower values require a shorter span of agreeing predictions.")}</span>
      </div>
    </div>
  )
}
