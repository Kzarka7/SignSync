// Practice progress on the Learn page, per sign label, on this device.
export const LEARN_PROGRESS_KEY = 'daloy:learn-progress'

export interface SignProgress {
  attempts: number
  passedAt?: string // ISO time of the latest pass
  lastTriedAt?: string
}
export type LearnProgress = Record<string, SignProgress>

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>
const defaultStorage = (): Storage | null => {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

export function readProgress(storage: Storage | null = defaultStorage()): LearnProgress {
  try {
    const saved = JSON.parse(storage?.getItem(LEARN_PROGRESS_KEY) ?? '{}')
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved as LearnProgress : {}
  } catch {
    return {}
  }
}

export function recordAttempt(label: string, passed: boolean, now = new Date().toISOString(),
  storage: Storage | null = defaultStorage()): LearnProgress {
  const progress = readProgress(storage)
  const previous = progress[label] ?? { attempts: 0 }
  progress[label] = { ...previous, attempts: previous.attempts + 1, lastTriedAt: now, ...(passed ? { passedAt: now } : {}) }
  try { storage?.setItem(LEARN_PROGRESS_KEY, JSON.stringify(progress)) } catch { /* not fatal */ }
  return progress
}

export type ProgressFilter = 'all' | 'not-passed' | 'passed'

export function matchesProgress(label: string, progress: LearnProgress, filter: ProgressFilter): boolean {
  if (filter === 'all') return true
  const passed = !!progress[label]?.passedAt
  return filter === 'passed' ? passed : !passed
}
