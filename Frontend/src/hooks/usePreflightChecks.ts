import { useCallback, useEffect, useState } from 'react'
import type { BackendHealth } from './useBackendHealth'
import { useSpeechSynthesis } from './useSpeechSynthesis'
import { createDiagnosticPredictor } from '../services/ws/diagnosticPredictor'
import { liveModelFor } from '../services/landmarks/liveRecognitionPolicy'
import { chooseEngine, type EngineChoice } from '../services/speech/speechEngine'
import { getSpeechOutputSettings, SPEECH_LANGUAGES } from '../services/speech/speechOutputSettings'
import { t } from '../i18n'
import { modelCheck, speechCheck, voiceCheck, type PreflightCheck } from '../services/sessionPreflight'

export interface PreflightChecks {
  model: PreflightCheck
  speech: PreflightCheck
  voice: PreflightCheck
  recheck: () => void
}

const browserHasSpeech = () => typeof window !== 'undefined' && Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition)

// Plan F1: the sign model, speech to text and the voice, checked on Session setup. The sign model check opens
// the connection Live uses and waits for the model's "ready", then closes it (the model stays loaded).
export function usePreflightChecks(server: BackendHealth): PreflightChecks {
  const synthesis = useSpeechSynthesis()
  const [attempt, setAttempt] = useState(0)
  const [model, setModel] = useState<'ready' | 'failed' | null>(null)
  const [engine, setEngine] = useState<EngineChoice | null>(null)

  useEffect(() => {
    if (server !== 'online') return
    let cancelled = false
    setModel(null)
    const predictor = createDiagnosticPredictor(liveModelFor('signs'))
    predictor.connect()
      .then(() => { if (!cancelled) setModel('ready') })
      .catch(() => { if (!cancelled) setModel('failed') })
      .finally(() => predictor.close())
    return () => { cancelled = true; predictor.close() }
  }, [server, attempt])

  useEffect(() => {
    let cancelled = false
    setEngine(null)
    void chooseEngine(getSpeechOutputSettings().inputLanguage).then(choice => { if (!cancelled) setEngine(choice) })
    return () => { cancelled = true }
  }, [server, attempt])

  const recheck = useCallback(() => setAttempt(value => value + 1), [])
  const language = synthesis.settings.language
  const languageName = t(SPEECH_LANGUAGES.find(option => option.value === language)?.label ?? language)
  return {
    model: modelCheck(server, model),
    speech: speechCheck(engine, browserHasSpeech()),
    voice: voiceCheck(synthesis.supported, synthesis.voices.length > 0, synthesis.hasVoiceFor(language), languageName),
    recheck,
  }
}
