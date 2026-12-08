import { useCallback, useEffect, useRef, useState } from 'react'
import { createSignUtteranceBuffer } from '../services/speech/signUtteranceBuffer'
import { fingerspelledToSentence, signsToSentenceDetailed, type SentenceSource } from '../services/speech/signSpeech'
import { getSpeechOutputSettings } from '../services/speech/speechOutputSettings'

export interface SignedUtterance {
  // Signs in the order they were signed (FSL order).
  glosses: string[]
  // The sentence built by the NLP layer once the signer pauses; null while signing.
  sentence: string | null
  source: SentenceSource | null
}

const EMPTY: SignedUtterance = { glosses: [], sentence: null, source: null }

// Connects confirmed signs to sentences: buffers signs until the signer
// pauses, turns the run into a sentence in the current output language
// (nlp/signsToText via signSpeech) and, when auto-speak is on, hands it to
// `speak`. The latest utterance is shown on the Live page either way.
export function useSignToSpeech(speak: (text: string) => void) {
  const speakRef = useRef(speak)
  speakRef.current = speak
  const [utterance, setUtterance] = useState<SignedUtterance>(EMPTY)
  const buffer = useRef<ReturnType<typeof createSignUtteranceBuffer> | null>(null)
  buffer.current ??= createSignUtteranceBuffer(labels => {
    const settings = getSpeechOutputSettings()
    const { text, source } = signsToSentenceDetailed(labels, settings.language)
    setUtterance({ glosses: labels, sentence: text, source })
    if (text && settings.autoSpeak) speakRef.current(text)
  })

  useEffect(() => () => buffer.current?.clear(), [])

  const showPending = () => setUtterance({ glosses: [...(buffer.current?.pending ?? [])], sentence: null, source: null })

  const addSign = useCallback((label: string) => {
    buffer.current?.add(label)
    showPending()
  }, [])

  // Composed sign (FATHER + MOTHER -> PARENTS): swap its first part if not yet spoken.
  const replaceSign = useCallback((partLabels: readonly string[], label: string) => {
    buffer.current?.replace(partLabels, label)
    showPending()
  }, [])

  // Recognition stopped or the mode changed: finish the sentence signed so far.
  const flushSigns = useCallback(() => buffer.current?.flush(), [])

  const speakFingerspelled = useCallback((word: string) => {
    buffer.current?.flush()
    if (!getSpeechOutputSettings().autoSpeak) return
    const sentence = fingerspelledToSentence(word)
    if (sentence) speakRef.current(sentence)
  }, [])

  return { addSign, replaceSign, flushSigns, speakFingerspelled, utterance }
}
