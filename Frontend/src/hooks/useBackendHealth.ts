import { useCallback, useEffect, useState } from 'react'
import { API_BASE_URL } from '../services/api/client'
import { healthUrl } from '../services/landmarks/liveMessages'

export type BackendHealth = 'checking' | 'online' | 'offline'

const POLL_MS = 10000
const TIMEOUT_MS = 3000

// Polls the FastAPI /health route so Live can say when the recognition
// server is down before the user presses Start.
export function useBackendHealth() {
  const [health, setHealth] = useState<BackendHealth>('checking')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    const check = async () => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
      try {
        const response = await fetch(healthUrl(API_BASE_URL), { signal: controller.signal, cache: 'no-store' })
        if (!cancelled) setHealth(response.ok ? 'online' : 'offline')
      } catch {
        if (!cancelled) setHealth('offline')
      } finally {
        clearTimeout(timer)
      }
    }
    void check()
    const interval = setInterval(check, POLL_MS)
    return () => { cancelled = true; clearInterval(interval) }
  }, [attempt])

  const recheck = useCallback(() => { setHealth('checking'); setAttempt(a => a + 1) }, [])
  return { health, recheck }
}
