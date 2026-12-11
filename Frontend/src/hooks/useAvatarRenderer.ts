import { useCallback, useEffect, useRef, useState } from 'react'
import { createAvatarRenderService } from '../services/avatar/avatarRenderService'
import type { AvatarEngine } from '../services/avatar/avatarEngine'
import { avatarSegments, LETTER_MS, type AvatarSegment } from '../services/avatar/avatarPlaylist'
import type { GlossToken } from '../services/signs/textToGlosses'
import { useAppSettings } from '../store/appSettingsStore'
import { AVATAR_SPEED_OPTIONS, type AvatarSpeedSetting } from '../services/appPreferences'

// How long each sign card is shown at 1x when the 3D avatar is off or
// unavailable. With the 3D avatar, each sign takes its animation's own length.
export const PLACEHOLDER_SIGN_MS = 1200
export const AVATAR_SPEEDS = AVATAR_SPEED_OPTIONS
export type AvatarSpeed = AvatarSpeedSetting

// The fingerspelled letter showing now: `token` is its chip, `index` the letter in it.
export interface FingerspellLetter {
  token: number
  index: number
  char: string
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

  // Plays the segments in order: sign runs on the 3D avatar (or as cards),
  // then fingerspelled names letter by letter. A newer play() or stop()
  // bumps `generation`, so callbacks from the old run are ignored.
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

    if (segment.kind === 'signs') {
      setLetter(null)
      if (avatar) {
        setCurrent(-1)
        avatar.play(segment.labels, {
          speed: speedRef.current,
          onSignStart: i => { if (token === generation.current) setCurrent(segment.offset + i) },
          onFinished: next,
        })
        return
      }
      // Sign-card fallback: one card per sign on a fixed timer.
      const card = (i: number) => {
        if (token !== generation.current) return
        if (i >= segment.labels.length) return next()
        setCurrent(segment.offset + i)
        timer.current = setTimeout(() => card(i + 1), PLACEHOLDER_SIGN_MS / speedRef.current)
      }
      card(0)
      return
    }

    setCurrent(-1)
    const show = (i: number) => {
      if (token === generation.current) setLetter({ token: segment.token, index: i, char: segment.letters[i] })
    }
    // Letter animations, once the avatar has them (A-Z clips from the Blender lane).
    if (avatar && segment.letters.every(ch => avatar.has(ch))) {
      avatar.play(segment.letters, { speed: speedRef.current, onSignStart: show, onFinished: next })
      return
    }
    // Until then: the avatar rests and each letter is shown over it.
    avatar?.stop()
    const step = (i: number) => {
      if (token !== generation.current) return
      if (i >= segment.letters.length) return next()
      show(i)
      timer.current = setTimeout(() => step(i + 1), LETTER_MS / speedRef.current)
    }
    step(0)
  }, [finish])

  const playTokens = useCallback((list: readonly GlossToken[]) => {
    const token = ++generation.current
    clear()
    const segments = avatarSegments(list)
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
