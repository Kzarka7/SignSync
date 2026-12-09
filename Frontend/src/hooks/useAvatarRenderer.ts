import { useCallback, useEffect, useRef, useState } from 'react'
import { createAvatarRenderService } from '../services/avatar/avatarRenderService'
import type { AvatarEngine } from '../services/avatar/avatarEngine'
import type { GlossToken } from '../services/signs/textToGlosses'
import { useAppSettings } from '../store/appSettingsStore'
import { AVATAR_SPEED_OPTIONS, type AvatarSpeedSetting } from '../services/appPreferences'

// How long each sign card is shown at 1x when the 3D avatar is off or
// unavailable. With the 3D avatar, each sign takes its animation's own length.
export const PLACEHOLDER_SIGN_MS = 1200
export const AVATAR_SPEEDS = AVATAR_SPEED_OPTIONS
export type AvatarSpeed = AvatarSpeedSetting

export function useAvatarRenderer() {
  const [isRendering, setIsRendering] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [tokens, setTokens] = useState<GlossToken[]>([])
  const [signs, setSigns] = useState<string[]>([])
  const [current, setCurrent] = useState(-1)
  const [speed, setSpeedState] = useState<AvatarSpeed>(() => useAppSettings.getState().avatarSpeed)
  const [caption, setCaption] = useState('Waiting for spoken input...')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const engine = useRef<AvatarEngine | null>(null)
  const speedRef = useRef(speed)
  speedRef.current = speed

  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => () => { clear(); engine.current?.stop() }, [])

  // Sign-card fallback: one card per sign on a fixed timer.
  const cardsFrom = useCallback((index: number, total: number) => {
    clear()
    if (index >= total) {
      setIsPlaying(false)
      setCurrent(-1)
      return
    }
    setCurrent(index)
    setIsPlaying(true)
    timer.current = setTimeout(() => cardsFrom(index + 1, total), PLACEHOLDER_SIGN_MS / speedRef.current)
  }, [])

  const play = useCallback((list: readonly string[]) => {
    clear()
    const avatar = engine.current
    if (!list.length) {
      avatar?.stop()
      setIsPlaying(false)
      setCurrent(-1)
      return
    }
    if (!avatar) {
      cardsFrom(0, list.length)
      return
    }
    setIsPlaying(true)
    setCurrent(-1)
    avatar.play(list, {
      speed: speedRef.current,
      onSignStart: index => setCurrent(index),
      onFinished: () => { setIsPlaying(false); setCurrent(-1) },
    })
  }, [cardsFrom])

  const render = useCallback(async (text: string) => {
    clear()
    setIsRendering(true)
    const result = await createAvatarRenderService().renderSpeech(text)
    setTokens(result.tokens)
    setSigns(result.signGlossSequence)
    setCaption(result.caption)
    setIsRendering(false)
    play(result.signGlossSequence)
    return result
  }, [play])

  const replay = useCallback(() => play(signs), [play, signs])
  const stop = useCallback(() => { clear(); engine.current?.stop(); setIsPlaying(false); setCurrent(-1) }, [])
  const setSpeed = useCallback((value: AvatarSpeed) => {
    setSpeedState(value)
    engine.current?.setSpeed(value)
  }, [])

  // AvatarView hands over the 3D engine once loaded, and null when it goes
  // away (setting off, no WebGL, load error, unmount).
  const bindEngine = useCallback((next: AvatarEngine | null) => {
    if (engine.current === next) return
    if (engine.current) {
      engine.current.stop()
      setIsPlaying(false)
      setCurrent(-1)
    }
    engine.current = next
  }, [])

  return { isRendering, isPlaying, caption, tokens, signs, current, speed, setSpeed, render, replay, stop, bindEngine }
}
