import { useCallback, useEffect, useRef } from 'react'
import { createSignUtteranceBuffer } from '../services/speech/signUtteranceBuffer'
import { fingerspelledToSentence, signsToSentence } from '../services/speech/signSpeech'
import { getSpeechOutputSettings } from '../services/speech/speechOutputSettings'

// Connects confirmed signs to text-to-speech: buffers signs into a sentence,
// builds it in the current output language, and hands it to `speak`.
// Does nothing while auto-speak is off.
export function useSignToSpeech(speak: (text: string) => void) {
  const speakRef = useRef(speak)
  speakRef.current = speak
  const buffer = useRef<ReturnType<typeof createSignUtteranceBuffer> | null>(null)
  buffer.current ??= createSignUtteranceBuffer(labels => {
    const sentence = signsToSentence(labels, getSpeechOutputSettings().language)
    if (sentence) speakRef.current(sentence)
  })

  useEffect(() => () => buffer.current?.clear(), [])

  const addSign = useCallback((label: string) => {
    if (getSpeechOutputSettings().autoSpeak) buffer.current?.add(label)
  }, [])

  // Composed sign (FATHER + MOTHER -> PARENTS): swap its first part if not yet spoken.
  const replaceSign = useCallback((partLabels: readonly string[], label: string) => {
    if (getSpeechOutputSettings().autoSpeak) buffer.current?.replace(partLabels, label)
  }, [])

  // Recognition stopped or the mode changed: say what was signed so far.
  const flushSigns = useCallback(() => buffer.current?.flush(), [])

  const speakFingerspelled = useCallback((word: string) => {
    if (!getSpeechOutputSettings().autoSpeak) return
    buffer.current?.flush()
    const sentence = fingerspelledToSentence(word)
    if (sentence) speakRef.current(sentence)
  }, [])

  return { addSign, replaceSign, flushSigns, speakFingerspelled }
}
