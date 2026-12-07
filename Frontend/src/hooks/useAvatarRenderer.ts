import { useCallback, useEffect, useRef, useState } from 'react'
import { createAvatarRenderService } from '../services/avatar/avatarRenderService'
import type { GlossToken } from '../services/signs/textToGlosses'

// How long each sign is shown in the placeholder at 1x. A real 3D player
// will use each animation's own length instead.
export const PLACEHOLDER_SIGN_MS = 1200
export const AVATAR_SPEEDS = [0.75, 1, 1.25] as const
export type AvatarSpeed = (typeof AVATAR_SPEEDS)[number]

export function useAvatarRenderer() {
  const [isRendering, setIsRendering] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [tokens, setTokens] = useState<GlossToken[]>([])
  const [signs, setSigns] = useState<string[]>([])
  const [current, setCurrent] = useState(-1)
  const [speed, setSpeed] = useState<AvatarSpeed>(1)
  const [caption, setCaption] = useState('Waiting for spoken input...')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const speedRef = useRef(speed)
  speedRef.current = speed

  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => clear, [])

  const playFrom = useCallback((index: number, total: number) => {
    clear()
    if (index >= total) {
      setIsPlaying(false)
      setCurrent(-1)
      return
    }
    setCurrent(index)
    setIsPlaying(true)
    timer.current = setTimeout(() => playFrom(index + 1, total), PLACEHOLDER_SIGN_MS / speedRef.current)
  }, [])

  const render = useCallback(async (text: string) => {
    clear()
    setIsRendering(true)
    const result = await createAvatarRenderService().renderSpeech(text)
    setTokens(result.tokens)
    setSigns(result.signGlossSequence)
    setCaption(result.caption)
    setIsRendering(false)
    playFrom(0, result.signGlossSequence.length)
    return result
  }, [playFrom])

  const replay = useCallback(() => playFrom(0, signs.length), [playFrom, signs.length])
  const stop = useCallback(() => { clear(); setIsPlaying(false); setCurrent(-1) }, [])

  return { isRendering, isPlaying, caption, tokens, signs, current, speed, setSpeed, render, replay, stop }
}
