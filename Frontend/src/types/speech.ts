// A single incremental update from the speech recognition engine — mirrors
// the shape of the Web Speech API's SpeechRecognitionResult closely enough
// that swapping the mock for the real thing needs no consumer changes.
export interface TranscriptUpdate {
  text: string
  isFinal: boolean
  // Average confidence (0-100) of the final results so far, when the engine reports one.
  confidence?: number | null
}
