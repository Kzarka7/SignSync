import { useCallback, useEffect, useRef, useState } from 'react'
import { decodeSigns, type Decoded, type DecoderContext, type DecoderSign, type DecodedSign } from '../services/nlp/contextDecoder'
export { decoderContextFrom } from '../services/nlp/contextDecoder'
import { parseState } from '../services/nlp/signsToText'
import { isSpelled, spelledWord } from '../services/nlp/signWords'
import { createUtteranceEndDetector, type UtteranceEndReason } from '../services/nlp/utteranceEnd'
import { signsToSentenceDetailed, type SentenceSource } from '../services/speech/signSpeech'
import { getSpeechOutputSettings } from '../services/speech/speechOutputSettings'

// Live's sign -> sentence path (LIVE_SENTENCE_MODE 'utterance'): confirmed
// signs collect into one utterance; each new sign re-reads the whole
// utterance in context (contextDecoder: TWO/V, WAVE_GREETING -> HELLO or
// GOODBYE ...); when the signer stops (utteranceEnd) the readings become one
// sentence, spoken if auto-speak is on and handed to `onFinal` as one message.

export interface SignedUtterance {
  // The readings so far, for the caption (spelled words as written).
  glosses: string[]
  // The sentence once the utterance ended; null while signing.
  sentence: string | null
  source: SentenceSource | null
}

export interface FinishedUtterance {
  signs: DecodedSign[]
  // Readings for the grammar (letter runs joined into FS: words).
  labels: string[]
  // English: the conversation log and History keep English text.
  sentence: string
  // In the speech output language: what the caption shows and the voice says.
  spoken: string
  spokenLanguage: 'en' | 'fil'
  source: SentenceSource
  reason: UtteranceEndReason
}

const EMPTY: SignedUtterance = { glosses: [], sentence: null, source: null }

const display = (labels: readonly string[]) => labels.map(label => isSpelled(label) ? spelledWord(label) : label)


type Entry = { requestId: string; label: string; score: number; decisionMs: number; alternatives?: { label: string; score: number }[] }

export function useSignedUtterance({ speak, onFinal, context }: {
  speak: (text: string) => void
  onFinal: (utterance: FinishedUtterance) => void
  context: () => DecoderContext
}) {
  const speakRef = useRef(speak); speakRef.current = speak
  const onFinalRef = useRef(onFinal); onFinalRef.current = onFinal
  const contextRef = useRef(context); contextRef.current = context
  const signs = useRef<DecoderSign[]>([])
  const decoded = useRef<Decoded>({ signs: [], labels: [] })
  const [utterance, setUtterance] = useState<SignedUtterance>(EMPTY)

  const detector = useRef<ReturnType<typeof createUtteranceEndDetector> | null>(null)
  detector.current ??= createUtteranceEndDetector({
    classify: () => parseState(decoded.current.labels),
    onEnd: reason => {
      // The finished sentence may leave out doubtful signs it cannot use (contextDecoder.ts, owner Q2).
      const final = signs.current.length ? decodeSigns(signs.current, contextRef.current(), { allowDrops: true }) : decoded.current
      signs.current = []
      decoded.current = { signs: [], labels: [] }
      if (!final.signs.length) return
      const settings = getSpeechOutputSettings()
      const english = signsToSentenceDetailed(final.labels, 'en')
      const spoken = settings.language === 'en' ? english : signsToSentenceDetailed(final.labels, settings.language)
      setUtterance({ glosses: display(final.labels), sentence: spoken.text, source: spoken.source })
      if (spoken.text && settings.autoSpeak) speakRef.current(spoken.text)
      if (english.text) onFinalRef.current({ ...final, sentence: english.text, spoken: spoken.text, spokenLanguage: settings.language, source: english.source, reason })
    },
  })

  useEffect(() => () => detector.current?.clear(), [])

  // A confirmed sign; `replaces` is the requestId of the part a composed sign (PARENTS) replaces.
  const add = useCallback((entry: Entry, replaces?: string) => {
    const sign: DecoderSign = { requestId: entry.requestId, label: entry.label, score: entry.score,
      decisionMs: entry.decisionMs, alternatives: entry.alternatives }
    const index = replaces === undefined ? -1 : signs.current.findIndex(existing => existing.requestId === replaces)
    if (index >= 0) signs.current = [...signs.current.slice(0, index), sign, ...signs.current.slice(index + 1)]
    else signs.current = [...signs.current, sign]
    decoded.current = decodeSigns(signs.current, contextRef.current())
    setUtterance({ glosses: display(decoded.current.labels), sentence: null, source: null })
    detector.current!.signAdded()
  }, [])

  // Hands out of view: lets a finished sentence end without waiting for the pause.
  const setHandsDown = useCallback((down: boolean) => detector.current!.setHandsDown(down), [])
  // A sign is being made: the pause before the sentence ends waits for it.
  const setSigning = useCallback((active: boolean) => detector.current!.setSigning(active), [])
  // Recognition stopped or staff replies: finish the sentence signed so far.
  const end = useCallback(() => detector.current!.end(), [])

  return { add, setHandsDown, setSigning, end, utterance }
}
