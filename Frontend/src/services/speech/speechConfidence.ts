// Speech recognition confidence for a spoken message, 0-100. Web Speech API
// gives each final result a confidence in 0-1; some engines report 0 when
// they don't know, so 0 (and anything out of range) is ignored. Null means
// no measured score - the message then shows none, never a made-up number.
export function averageSpeechConfidence(values: readonly number[]): number | null {
  const valid = values.filter(value => Number.isFinite(value) && value > 0 && value <= 1)
  if (!valid.length) return null
  return Math.round(valid.reduce((sum, value) => sum + value, 0) / valid.length * 1000) / 10
}
