// Mirrors a single translated utterance, whether it originates from the
// sign-detection pipeline, the speech-to-text pipeline, or a manually
// selected quick phrase.
export type MessageSource = 'sign' | 'speech' | 'phrase'
export type RecognitionMode = 'v5' | 'p4-candidate'
export type LabRecognitionMode =
  'lab-grouped' | 'lab-clip' | 'lab-alphabet' | 'lab-stage2' | 'lab-signs38' | 'lab-signs38-clip' | 'lab-signs33'
  | 'lab-signs43-numbers' | 'lab-signs43-shape-motion' | 'lab-signs43-similarity' | 'lab-signs43-similarity-v2'
  | 'lab-signs43-motion-e'
  | 'lab-signs75-multi-batch'
  | 'lab-signs32-standalone' | 'lab-signs32-standalone-v4' | 'lab-signs32-standalone-v5' | 'lab-signs32-standalone-v5-motion' | 'lab-signs32-similarity'
  | 'lab-signs74-combined' | 'lab-signs74-motion-e' | 'lab-signs74-motion-e-v2' | 'lab-signs74-motion-e-v2-fusion' | 'lab-signs74-motion-e-v4' | 'lab-signs100-motion-e-v1'
  | 'lab-alphabet-motion-e-v3'
  | 'lab-ix-poss-pilot' | 'lab-ix-poss-motion'
  | 'lab-joint-v2-signs' | 'lab-joint-v2-letters' | 'lab-joint-v2-all'
  | 'lab-joint-v3-signs' | 'lab-joint-v3-letters' | 'lab-joint-v3-all'

// One score per recognition/translation pipeline stage. Which keys show
// up depends on the message's source - a 'sign' message never carries
// speechRecognition, a 'speech' message never carries handSignRecognition -
// never invent a score for a stage that didn't run on that message.
export type ConfidenceCategory = 'handSignRecognition' | 'speechRecognition' | 'translation'
export type ConfidenceBreakdown = Partial<Record<ConfidenceCategory, number>>

export interface ConversationMessage {
  id: string
  sessionId: string
  source: MessageSource
  text: string
  timestamp: string // ISO 8601
  // 0-100, from the ML model. Absent for manually-selected phrases, which
  // were never run through detection - never fake a number here. When
  // confidenceBreakdown is present, this is that breakdown's average -
  // kept alongside it so existing average-only views (Live Conversation,
  // the History list) don't need to know about categories at all.
  confidence?: number
  // Per-stage detail behind `confidence` above. Absent wherever
  // `confidence` itself is absent (phrases).
  confidenceBreakdown?: ConfidenceBreakdown
  // A 'speech' message staff typed instead of spoke (no recognition ran).
  typed?: boolean
  // A 'phrase' message: the reply language it was sent in ('fil' shows the
  // Filipino wording; the stored text stays English for the avatar).
  language?: 'en' | 'fil'
  // Sign messages the user corrected: what the model originally showed.
  // `text` then holds the corrected sign; `confidence` stays the model's
  // score for its own (wrong) guess.
  correctedFrom?: string
  // A signed utterance (several signs read as one sentence): its signs in
  // order, and `text` holds the sentence. Absent on one-sign messages.
  glosses?: SignedGloss[]
  // A signed sentence in the speech-output language it was spoken in: what
  // the Live subtitle shows (text stays English for the log and History).
  spoken?: { text: string; language: 'en' | 'fil' }
  // Plan F3: what a saved session records, so exports explain themselves.
  // A spoken 'speech' message: the engine that heard it (absent on typed replies and phrases).
  speechEngine?: SpeechEngineUsed
  // 'speech' and 'phrase' messages: the signs the avatar was given for this message, in order. Fingerspelled
  // words are written fs-NAME (spelled letter by letter). Empty when nothing in the message had a sign.
  avatarGlosses?: string[]
  // 'speech' and 'phrase' messages: the words that had no sign and were not fingerspelled (only in the caption).
  unsignedWords?: string[]
}

// Which speech-to-text engine turned staff's voice into a message:
//   browser-online     - the browser's own speech service (audio goes to Google/Microsoft)
//   browser-on-device  - the same browser API with the language pack on this computer
//   whisper            - SignSync's backend on this PC; `model` is the Whisper model that read the sent text
//                        ("base" for the live words, "small" when the final pass used it)
export interface SpeechEngineUsed {
  kind: 'browser-online' | 'browser-on-device' | 'whisper'
  model?: string
}

// One sign of a signed utterance: what it was read as in the sentence and
// what the model recognized (they differ when context decided, e.g. V -> TWO).
export interface SignedGloss {
  // The sign's own recognition id (corrections are saved under it).
  requestId?: string
  label: string
  recognized: string
  // 0-1, the model's score for the recognized label.
  score: number
  // 'dropped': left out of the sentence as a doubtful sign it could not use (shown struck through).
  decodedBy: 'model' | 'class' | 'context' | 'dropped'
  // Set when the user corrected this sign: what it was read as before.
  correctedFrom?: string
  // The model's top 3 for this sign and when it was accepted (ms into the recognition run), kept so saved
  // conversations can be replayed through the sentence layer (plan E2).
  alternatives?: { label: string; score: number }[]
  decisionMs?: number
}

// The envelope the future WebSocket stream will emit. Kept separate from
// ConversationMessage so transport-level fields never leak into UI state.
export interface SignRequest {
  requestId: string
  featureOrder: string[]
  frames: { timestamp: number; features: number[]; valid: boolean }[]
  preview?: true
}

export interface SignPrediction {
  inputKind?: 'static' | 'temporal' | 'joint' | 'unusable'
  inputReason?: string
  motion?: number
  rejectionReason?: 'insufficient_hand_visibility' | 'alphabet_input_mismatch' | 'alphabet_low_confidence' | 'alphabet_low_margin'
    | 'stage2_low_confidence' | 'stage2_low_margin'
  confidenceThreshold?: number
  marginThreshold?: number
  staticCandidate?: { label: string; score: number; margin: number }
  temporalCandidate?: { label: string; score: number; margin: number }
  jHandshapeSupported?: boolean
  requestId: string
  label: string
  score: number
  accepted: boolean
  inferenceMs: number
  frameCount: number
  top3: { label: string; score: number }[]
  model: string
  // Joint v2 All mode: each label family's best label with its own (unrenormalised) score.
  familyBest?: { sign: { label: string; score: number; accepted: boolean }; letter: { label: string; score: number; accepted: boolean } }
}

export type TranslationSocketEvent =
  | { type: 'prediction'; payload: SignPrediction }
  | { type: 'status'; payload: { state: 'loading' | 'ready' | 'disconnected'; message: string;
      diagnosticsProtocol?: number; recognizerId?: string; execution?: string; runs?: string[]; supportsShortPreview?: boolean } }
  | { type: 'error'; payload: { requestId?: string; message: string } }

export interface DeviceStatusEvent {
  camera?: string
  hands?: string
  face?: string
  microphone?: string
  speaker?: string
  ai?: string
  lightLevel?: string
}
