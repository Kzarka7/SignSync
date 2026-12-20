import { useCallback, useEffect, useRef, useState } from 'react'
import { createAvatarRenderService, type AvatarRenderResult } from '../services/avatar/avatarRenderService'
import { enqueueReply, type QueuedReply } from '../services/avatar/avatarQueue'
import type { AvatarEngine } from '../services/avatar/avatarEngine'
import { avatarSegments, LETTER_MS, type AvatarItem, type AvatarSegment } from '../services/avatar/avatarPlaylist'
import type { GlossToken } from '../services/signs/textToGlosses'
import { useAppSettings } from '../store/appSettingsStore'
import { AVATAR_SPEED_OPTIONS, type AvatarSpeedSetting } from '../services/appPreferences'

// How long each sign card is shown at 1x when the 3D avatar is off or
// unavailable. With the 3D avatar, each sign takes its animation's own length.
export const PLACEHOLDER_SIGN_MS = 1200
export const AVATAR_SPEEDS = AVATAR_SPEED_OPTIONS
export type AvatarSpeed = AvatarSpeedSetting

// The fingerspelled letter showing now: `token` is its chip, `index` the letter in it;
// `clip` is true while the 3D avatar signs it (its A-Z clip), false when shown over a resting avatar.
export interface FingerspellLetter {
  token: number
  index: number
  char: string
  clip: boolean
}

export function useAvatarRenderer() {
  const [isRendering, setIsRendering] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [tokens, setTokens] = useState<GlossToken[]>([])
  const [signs, setSigns] = useState<string[]>([])
  const [current, setCurrent] = useState(-1)
  const [letter, setLetter] = useState<FingerspellLetter | null>(null)
  const [speed, setSpeedState] = useState<AvatarSpeed>(() => useAppSettings.getState().avatarSpeed)
  const [caption, setCaption] = useState('Waiting for spoken input...')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const engine = useRef<AvatarEngine | null>(null)
  const generation = useRef(0)
  const speedRef = useRef(speed)
  speedRef.current = speed
  // Plan E6: the reply being signed (or a replay), and the replies waiting for it to finish.
  const playing = useRef<QueuedReply | null>(null)
  const queue = useRef<QueuedReply[]>([])
  const [queued, setQueued] = useState(0)
  // The words of the reply whose signs are shown, so the sentence above the chips follows the playing reply.
  const [text, setText] = useState<string | null>(null)
  const startNext = useRef<(reply: QueuedReply) => void>(() => {})

  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => () => { generation.current++; clear(); engine.current?.stop() }, [])

  const finish = useCallback(() => {
    clear()
    setIsPlaying(false)
    setCurrent(-1)
    setLetter(null)
  }, [])

  // A reply's signs are done (or could not play): the next waiting reply starts.
  const ended = useCallback(() => {
    finish()
    playing.current = null
    const next = queue.current.shift()
    setQueued(queue.current.length)
    if (next) startNext.current(next)
  }, [finish])

  // Plays the segments in order. A run with clips plays on the 3D avatar as
  // one chained sequence: signs and fingerspelled letters (A-Z clips) flow
  // into each other, each letter held for its clip's own length. Items with
  // no clip, or every item when the 3D avatar is off, are shown on a timer:
  // sign cards, or the letter over the resting avatar. A newer play() or
  // stop() bumps `generation`, so callbacks from the old run are ignored.
  const run = useCallback((segments: readonly AvatarSegment[], index: number, token: number) => {
    if (token !== generation.current) return
    clear()
    const segment = segments[index]
    if (!segment) {
      ended()
      return
    }
    const next = () => run(segments, index + 1, token)
    const avatar = engine.current
    setIsPlaying(true)

    const show = (item: AvatarItem, clip: boolean) => {
      if (token !== generation.current) return
      if (item.kind === 'sign') {
        setLetter(null)
        setCurrent(item.sign)
      } else {
        setCurrent(-1)
        setLetter({ token: item.token, index: item.index, char: item.label, clip })
      }
    }

    if (segment.kind === 'clips' && avatar) {
      setCurrent(-1)
      setLetter(null)
      const labels = segment.items.map(item => item.label)
      avatar.play(labels, {
        speed: speedRef.current,
        onSignStart: i => show(segment.items[i], true),
        onFinished: next,
      })
      return
    }

    // Timed: the avatar rests; one sign card or letter at a time.
    avatar?.stop()
    const step = (i: number) => {
      if (token !== generation.current) return
      const item = segment.items[i]
      if (!item) return next()
      show(item, false)
      const ms = item.kind === 'sign' ? PLACEHOLDER_SIGN_MS : LETTER_MS
      timer.current = setTimeout(() => step(i + 1), ms / speedRef.current)
    }
    step(0)
  }, [ended])

  const playTokens = useCallback((list: readonly GlossToken[]) => {
    const token = ++generation.current
    clear()
    const avatar = engine.current
    const segments = avatarSegments(list, avatar ? label => avatar.has(label) : undefined)
    if (!segments.length) {
      engine.current?.stop()
      ended()
      return
    }
    run(segments, 0, token)
  }, [ended, run])

  const start = useCallback(async (reply: QueuedReply): Promise<AvatarRenderResult> => {
    playing.current = reply
    clear()
    setIsRendering(true)
    const result = await createAvatarRenderService().renderSpeech(reply.text)
    setTokens(result.tokens)
    setSigns(result.signGlossSequence)
    setCaption(result.caption)
    setText(reply.text)
    setIsRendering(false)
    playTokens(result.tokens)
    return result
  }, [playTokens])
  startNext.current = reply => { void start(reply) }

  // A new reply: signed now if the avatar is free, else after the one it is signing (plan E6).
  // Returns null when the reply waits, or is dropped as a quick phrase already playing or waiting.
  const render = useCallback(async (text: string, options: { phrase?: boolean } = {}): Promise<AvatarRenderResult | null> => {
    const reply = { text, phrase: options.phrase === true }
    if (playing.current) {
      queue.current = enqueueReply(queue.current, reply, playing.current)
      setQueued(queue.current.length)
      return null
    }
    return start(reply)
  }, [start])

  const replay = useCallback(() => {
    playing.current = { text: text ?? '', phrase: false }
    playTokens(tokens)
  }, [playTokens, tokens, text])
  // Stop ends the signing and drops the replies waiting.
  const stop = useCallback(() => {
    generation.current++
    engine.current?.stop()
    finish()
    playing.current = null
    queue.current = []
    setQueued(0)
  }, [finish])
  const setSpeed = useCallback((value: AvatarSpeed) => {
    setSpeedState(value)
    engine.current?.setSpeed(value)
  }, [])

  // AvatarView hands over the 3D engine once loaded, and null when it goes
  // away (setting off, no WebGL, load error, unmount).
  const bindEngine = useCallback((next: AvatarEngine | null) => {
    if (engine.current === next) return
    const interrupted = engine.current !== null && playing.current !== null
    if (engine.current) {
      generation.current++
      engine.current.stop()
      finish()
    }
    engine.current = next
    // The reply cut off by the engine change counts as done; the waiting ones go on.
    if (interrupted) ended()
  }, [finish, ended])

  return { isRendering, isPlaying, caption, text, queued, tokens, signs, current, letter, speed, setSpeed, render, replay, stop, bindEngine }
}
