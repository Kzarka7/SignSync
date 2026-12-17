export const RECOGNITION_SETTING_LIMITS = {
  minimumConfidence: { min: 50, max: 100, step: 1 },
  acceptanceMs: { min: 1, max: 1000, step: 1 },
} as const

type RecognitionSettings = { minimumConfidence: number; acceptanceMs: number }
// Owner 2026-12-17 ("2026-12-17 Sign Recognition Improvement Plan" 1.1): 90% and 50 ms by default, still adjustable.
// The 250 ms follow-on rule (jointV2Gates FOLLOW_ON_CONFIRMATION_MS) keeps transitions out at this fast acceptance.
export const DEFAULT_RECOGNITION_SETTINGS = { minimumConfidence: 90, acceptanceMs: 50 } as const
// Bumped when the defaults change: values saved under an older version are dropped once, so every browser starts on
// the new defaults; anything the user sets afterwards is kept.
export const RECOGNITION_SETTINGS_VERSION = 2
const storageKey = 'signsync.recognitionSettings'
let unsavedSettings: RecognitionSettings | undefined

function validValue(key: keyof RecognitionSettings, value: number | undefined) {
  const { min, max } = RECOGNITION_SETTING_LIMITS[key]
  return value !== undefined && Number.isInteger(value) && value >= min && value <= max ? value : DEFAULT_RECOGNITION_SETTINGS[key]
}

export function getRecognitionSettings(): RecognitionSettings {
  if (unsavedSettings) return unsavedSettings
  try {
    const raw = localStorage.getItem(storageKey)
    const parsed = raw ? JSON.parse(raw) as (Partial<RecognitionSettings> & { version?: number }) | null : null
    const saved = parsed?.version === RECOGNITION_SETTINGS_VERSION ? parsed : null
    return {
      minimumConfidence: validValue('minimumConfidence', saved?.minimumConfidence),
      acceptanceMs: validValue('acceptanceMs', saved?.acceptanceMs),
    }
  } catch {
    return { ...DEFAULT_RECOGNITION_SETTINGS }
  }
}

export function updateRecognitionSettings(partial: Partial<RecognitionSettings>): RecognitionSettings {
  const settings = { ...getRecognitionSettings(), ...partial }
  const next = {
    minimumConfidence: validValue('minimumConfidence', settings.minimumConfidence),
    acceptanceMs: validValue('acceptanceMs', settings.acceptanceMs),
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...next, version: RECOGNITION_SETTINGS_VERSION }))
    unsavedSettings = undefined
  } catch {
    unsavedSettings = next
  }
  return next
}
