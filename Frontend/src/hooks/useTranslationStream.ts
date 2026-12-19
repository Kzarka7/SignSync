import { useCallback, useEffect, useRef, useState } from 'react'
import { ConfidenceBreakdown, ConversationMessage, SignPrediction, SignRequest, RecognitionMode, type SignedGloss, type SpeechEngineUsed } from '../types/message'
import { avatarRecord } from '../services/signs/textToGlosses'
import { createTranslationSocket, ITranslationSocket } from '../services/ws/translationSocket'
import { averageConfidence } from '../utils/confidence'
import { useSessionStore } from '../store/sessionStore'
import { applyCorrection, applyGlossCorrection, applyMeaning } from '../services/signCorrections'
import { replaceOrAppend } from '../services/landmarks/transcriptDelivery'
import { liveConversation } from '../services/liveConversation'

const currentSessionId = () => useSessionStore.getState().sessionId ?? 'live'

export function useTranslationStream(externalRecognition = false) {
  const [mode, setMode] = useState<RecognitionMode>('v5')
  // Live (externalRecognition) keeps its messages in liveConversation, so leaving the page and coming
  // back, or a re-mount, shows the conversation so far; History saving reads the same store.
  const [messages, setMessageState] = useState<ConversationMessage[]>(() => externalRecognition ? liveConversation.messages(currentSessionId()) : [])
  const setMessages = useCallback((update: (previous: ConversationMessage[]) => ConversationMessage[]) => {
    setMessageState(previous => {
      const next = update(previous)
      if (externalRecognition && next !== previous) liveConversation.save(currentSessionId(), next)
      return next
    })
  }, [externalRecognition])
  const [connection, setConnection] = useState<'loading' | 'ready' | 'disconnected'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [prediction, setPrediction] = useState<SignPrediction | null>(null)
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const socketRef = useRef<ITranslationSocket | null>(null)
  const pending = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const added = useRef(new Set<string>())

  const clearPending = useCallback(() => {
    pending.current = null
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setBusy(false)
  }, [])

  useEffect(() => {
    if (externalRecognition) return
    const socket = createTranslationSocket(mode)
    socketRef.current = socket
    setConnection('loading')
    setError(null)
    setPrediction(null)
    clearPending()
    socket.connect((event) => {
      if (event.type === 'status') {
        setConnection(event.payload.state)
        if (event.payload.state === 'disconnected') clearPending()
      } else if (event.type === 'error') {
        setError(event.payload.message)
        clearPending()
      } else if (event.type === 'prediction' && event.payload.requestId === pending.current) {
        setPrediction(event.payload)
        const result = event.payload
        if (mode === 'p4-candidate' && result.accepted && !result.rejectionReason
            && !['REST', 'IDLE', 'IDLE_MOVEMENT'].includes(result.label)
            && !added.current.has(result.requestId)) {
          added.current.add(result.requestId)
          const confidence = Math.round(result.score * 1000) / 10
          setMessages(prev => [...prev, {
            id: result.requestId, sessionId: useSessionStore.getState().sessionId ?? 'live',
            source: 'sign', text: result.label.replace(/_/g, ' '), timestamp: new Date().toISOString(),
            confidence, confidenceBreakdown: { handSignRecognition: confidence },
          }])
        }
        clearPending()
      }
    })
    return () => {
      socket.disconnect()
      if (timer.current) clearTimeout(timer.current)
      pending.current = null
    }
  }, [attempt, clearPending, mode, externalRecognition, setMessages])

  // `replaces`: a composed sign (PARENTS) takes the place of its first part's message (FATHER).
  const appendConfirmedSign = useCallback((entry: {requestId: string; label: string; score: number}, replaces?: string) => {
    if (!externalRecognition || added.current.has(entry.requestId) || ['REST','IDLE','IDLE_MOVEMENT'].includes(entry.label)) return
    added.current.add(entry.requestId)
    const confidence = Math.round(entry.score * 1000) / 10
    const message: ConversationMessage = {id:entry.requestId, sessionId:useSessionStore.getState().sessionId ?? 'live',
      source:'sign',text:entry.label.replace(/_/g,' '),timestamp:new Date().toISOString(),
      confidence,confidenceBreakdown:{handSignRecognition:confidence}}
    setMessages(prev => replaceOrAppend(prev, message, replaces))
  }, [externalRecognition, setMessages])

  // A signed utterance read as one sentence (useSignedUtterance): one message,
  // its signs kept as glosses. Confidence is the weakest sign's: a sentence is
  // only as sure as its least sure sign.
  const appendSignedUtterance = useCallback((utterance: { sentence: string; spoken?: string; spokenLanguage?: 'en' | 'fil'
    signs: { requestId: string; label: string; score: number; reading: string; decodedBy: SignedGloss['decodedBy']
      decisionMs?: number; alternatives?: readonly { label: string; score: number }[] }[] }) => {
    const first = utterance.signs[0]
    if (!externalRecognition || !first || !utterance.sentence.trim() || added.current.has(first.requestId)) return
    added.current.add(first.requestId)
    const confidence = Math.round(Math.min(...utterance.signs.map(sign => sign.score)) * 1000) / 10
    const message: ConversationMessage = { id: first.requestId, sessionId: useSessionStore.getState().sessionId ?? 'live',
      source: 'sign', text: utterance.sentence, timestamp: new Date().toISOString(),
      confidence, confidenceBreakdown: { handSignRecognition: confidence },
      // A left-out sign keeps its recognized label (shown struck through; Correct puts it back).
      glosses: utterance.signs.map(sign => ({ requestId: sign.requestId, label: sign.decodedBy === 'dropped' ? sign.label : sign.reading,
        recognized: sign.label, score: sign.score, decodedBy: sign.decodedBy,
        ...(sign.alternatives?.length ? { alternatives: sign.alternatives.map(({ label, score }) => ({ label, score })) } : {}),
        ...(sign.decisionMs !== undefined ? { decisionMs: Math.round(sign.decisionMs) } : {}) })),
      ...(utterance.spoken?.trim() && utterance.spokenLanguage ? { spoken: { text: utterance.spoken, language: utterance.spokenLanguage } } : {}) }
    setMessages(prev => prev.some(existing => existing.id === message.id) ? prev : [...prev, message])
  }, [externalRecognition, setMessages])

  const correctGloss = useCallback((messageId: string, glossIndex: number, correctedLabel: string) => {
    setMessages(prev => applyGlossCorrection(prev, messageId, glossIndex, correctedLabel))
  }, [setMessages])

  const correctMessage = useCallback((messageId: string, correctedLabel: string) => {
    setMessages(prev => applyCorrection(prev, messageId, correctedLabel))
  }, [setMessages])

  // Correct -> Other meanings: the signer's sentence read another way the signs allow.
  const chooseMeaning = useCallback((messageId: string, meaning: { en: string; spoken?: string }) => {
    setMessages(prev => applyMeaning(prev, messageId, meaning))
  }, [setMessages])

  const submitFingerspelling = (draft: string, letterScores: readonly number[]) => {
    const text = draft.trim()
    if (!text) return false
    const confidence = letterScores.length
      ? Math.round(letterScores.reduce((sum, score) => sum + score, 0) / letterScores.length * 1000) / 10
      : undefined
    setMessages(prev => [...prev, {
      id: crypto.randomUUID(), sessionId: useSessionStore.getState().sessionId ?? 'live',
      source: 'sign', text, timestamp: new Date().toISOString(),
      ...(confidence === undefined ? {} : { confidence, confidenceBreakdown: { handSignRecognition: confidence } }),
    }])
    return true
  }

  const sendSign = useCallback((request: SignRequest) => {
    if (connection !== 'ready' || pending.current) return false
    setError(null)
    setPrediction(null)
    pending.current = request.requestId
    if (!socketRef.current?.sendSign(request)) {
      clearPending()
      setError('Recognition is not connected. Reconnect and record again.')
      return false
    }
    setBusy(true)
    timer.current = setTimeout(() => {
      clearPending()
      setError('Recognition timed out. Reconnect before trying again.')
      setConnection('disconnected')
      socketRef.current?.disconnect()
    }, 30000)
    return true
  }, [connection, clearPending])

  const addPrediction = () => {
    if (mode !== 'v5' || !prediction?.accepted || added.current.has(prediction.requestId)) return
    added.current.add(prediction.requestId)
    const confidence = Math.round(prediction.score * 100)
    setMessages(prev => [...prev, {
      id: prediction.requestId, sessionId: useSessionStore.getState().sessionId ?? 'live',
      source: 'sign', text: prediction.label.replace(/_/g, ' '), timestamp: new Date().toISOString(),
      confidence, confidenceBreakdown: { handSignRecognition: confidence },
    }])
    setPrediction(null)
  }

  const endSession = () => {
    socketRef.current?.sendControl('end-session')
    socketRef.current?.disconnect()
    clearPending()
  }
  const exportSession = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(messages, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'signsync-conversation.json'
    link.click()
    URL.revokeObjectURL(url)
  }
  // Speech confidence is the browser's own measure (see speechConfidence.ts);
  // without one the message carries no score. Nothing else is measured for
  // speech, so there is no 'translation' score.
  // Plan F3: the engine that heard a spoken reply (never on typed ones), and for every reply the avatar's signs
  // and the words with no sign, so a saved session explains itself.
  const submitSpeech = (text: string, speechConfidence: number | null = null, typed = false, speechEngine: SpeechEngineUsed | null = null) => {
    const scored = typeof speechConfidence === 'number'
    const confidenceBreakdown: ConfidenceBreakdown | undefined = scored ? { speechRecognition: speechConfidence } : undefined
    setMessages(prev => [...prev, {
      id: crypto.randomUUID(), sessionId: useSessionStore.getState().sessionId ?? 'live', source: 'speech', text,
      timestamp: new Date().toISOString(), ...(typed ? { typed: true } : {}),
      ...(confidenceBreakdown ? { confidence: averageConfidence(confidenceBreakdown), confidenceBreakdown } : {}),
      ...(!typed && speechEngine ? { speechEngine } : {}),
      ...avatarRecord(text),
    }])
  }
  const submitPhrase = (text: string, language: 'en' | 'fil' = 'en') => {
    setMessages(prev => [...prev, {
      id: crypto.randomUUID(), sessionId: useSessionStore.getState().sessionId ?? 'live', source: 'phrase', text, language,
      timestamp: new Date().toISOString(), ...avatarRecord(text),
    }])
  }
  const selectMode = (next: RecognitionMode) => {
    if (next === mode || busy) return
    socketRef.current?.disconnect()
    clearPending()
    setConnection('loading')
    setPrediction(null)
    setError(null)
    setMode(next)
  }
  return { messages, endSession, exportSession, submitSpeech, submitPhrase, submitFingerspelling, connection, error, mode, selectMode, appendConfirmedSign, appendSignedUtterance, correctMessage, correctGloss, chooseMeaning,
    prediction, busy, sendSign, addPrediction, reconnect: () => setAttempt(a => a + 1) }
}
