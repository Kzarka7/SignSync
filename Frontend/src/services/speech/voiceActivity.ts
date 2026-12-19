// Plan E3: auto-send waits for the voice to stop, not only for the words to stop changing.
//
// Both speech engines update the words in bursts: the browser engine can hold a phrase for a second or more while
// the person is still talking, and Whisper's live words arrive every chunk. With only "the words stopped changing"
// as the signal, a long breath or a slow word could start the countdown mid-sentence. The microphone level says
// directly whether someone is talking. The noise floor is the quietest level of the last few seconds: speech always
// has short gaps between words that fall back to the room's level, while a fan or air conditioner is steady, so the
// floor becomes the fan and the fan never counts as voice.

export const VOICE_ACTIVITY_SETTINGS = {
  // Voice: this many dB above the noise floor...
  aboveFloorDb: 12,
  // ...and at least this loud (dBFS), so a near-silent room never counts as voice.
  minVoiceDb: -55,
  // The floor is the lowest level read in this window.
  floorWindowMs: 3000,
  // Short gaps between syllables and words still count as voice.
  hangoverMs: 250,
} as const

export type VoiceActivitySettings = typeof VOICE_ACTIVITY_SETTINGS

// Root-mean-square level of one block of samples (-1..1), in dBFS. Silence is -100.
export function levelDb(samples: ArrayLike<number>): number {
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
  const rms = samples.length ? Math.sqrt(sum / samples.length) : 0
  return rms > 0 ? Math.max(-100, 20 * Math.log10(rms)) : -100
}

export function createVoiceDetector(settings: VoiceActivitySettings = VOICE_ACTIVITY_SETTINGS) {
  // Readings that can still be the window's minimum (rising levels, oldest first).
  const window: { at: number; db: number }[] = []
  let floor = -100
  let lastVoiceAt: number | null = null

  return {
    // One level reading; returns whether the person counts as talking at `now` (ms).
    update(db: number, now: number): boolean {
      while (window.length && window[window.length - 1].db >= db) window.pop()
      window.push({ at: now, db })
      while (window[0].at < now - settings.floorWindowMs) window.shift()
      floor = window[0].db
      if (db >= settings.minVoiceDb && db >= floor + settings.aboveFloorDb) lastVoiceAt = now
      return lastVoiceAt !== null && now - lastVoiceAt <= settings.hangoverMs
    },
    // When voice was last heard (ms), or null if never.
    lastVoiceAt: () => lastVoiceAt,
    floorDb: () => floor,
  }
}

// Milliseconds left before auto-send may fire: the countdown starts at whichever came last, the last new words or
// the last voice. Without a level reading (no microphone access for it), the words alone decide, as before E3.
export function autoSendWait({ now, lastTextAt, lastVoiceAt, delayMs }: {
  now: number; lastTextAt: number; lastVoiceAt: number | null; delayMs: number
}): number {
  return Math.max(0, Math.max(lastTextAt, lastVoiceAt ?? -Infinity) + delayMs - now)
}
