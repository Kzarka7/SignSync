import { useCallback, useEffect, useRef, useState } from 'react'
import { createAvatarRenderService } from '../services/avatar/avatarRenderService'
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
      finish()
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
  }, [finish])

  const playTokens = useCallback((list: readonly GlossToken[]) => {
    const token = ++generation.current
    clear()
    const avatar = engine.current
    const segments = avatarSegments(list, avatar ? label => avatar.has(label) : undefined)
    if (!segments.length) {
      engine.current?.stop()
      finish()
      return
    }
    run(segments, 0, token)
  }, [finish, run])

  const render = useCallback(async (text: string) => {
    clear()
    setIsRendering(true)
    const result = await createAvatarRenderService().renderSpeech(text)
    setTokens(result.tokens)
    setSigns(result.signGlossSequence)
    setCaption(result.caption)
    setIsRendering(false)
    playTokens(result.tokens)
    return result
  }, [playTokens])

  const replay = useCallback(() => playTokens(tokens), [playTokens, tokens])
  const stop = useCallback(() => {
    generation.current++
    engine.current?.stop()
    finish()
  }, [finish])
  const setSpeed = useCallback((value: AvatarSpeed) => {
    setSpeedState(value)
    engine.current?.setSpeed(value)
  }, [])

  // AvatarView hands over the 3D engine once loaded, and null when it goes
  // away (setting off, no WebGL, load error, unmount).
  const bindEngine = useCallback((next: AvatarEngine | null) => {
    if (engine.current === next) return
    if (engine.current) {
      generation.current++
      engine.current.stop()
      finish()
    }
    engine.current = next
  }, [finish])

  return { isRendering, isPlaying, caption, tokens, signs, current, letter, speed, setSpeed, render, replay, stop, bindEngine }
}
