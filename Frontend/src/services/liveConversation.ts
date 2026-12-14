import type { ConversationMessage } from '../types/message'
import type { ConversationType } from '../types/conversation'
import type { SavedSession } from '../types/session'
import type { CameraCheckResult } from './landmarks/cameraCheck'

// The running Live conversation, kept outside the page so leaving Live and coming back (or a
// re-mount) doesn't lose it, and written to localStorage so a closed or crashed tab can still
// be saved to History on the next load. Cleared when the conversation is saved.
//
// Every way out of Live ends the conversation and saves it to History, like End conversation:
//   - End conversation, or another page from the sidebar / browser back after "End this
//     conversation?" (shouldGuardLeave, in the page)
//   - reload or close: the browser asks first where it allows it; the page saves on pagehide
//   - a tab that died without pagehide: recoverUnsavedConversation on the next load

const STORAGE_KEY = 'daloy:live-conversation'

export interface LiveSessionMeta {
  sessionName: string
  conversationType: ConversationType
  cameraCheck: CameraCheckResult | null
}

export interface StoredConversation {
  sessionId: string
  messages: ConversationMessage[]
  meta?: LiveSessionMeta
  startedAt?: number // epoch ms
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

export function createLiveConversationStore(storage: Storage | null) {
  let current: StoredConversation | null = null
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed.sessionId === 'string' && Array.isArray(parsed.messages)) current = parsed
  } catch {
    current = null
  }
  const persist = () => {
    try {
      if (current) storage?.setItem(STORAGE_KEY, JSON.stringify(current))
      else storage?.removeItem(STORAGE_KEY)
    } catch {
      // Storage full or unavailable: the conversation still survives navigation in memory.
    }
  }
  const forSession = (sessionId: string) => current?.sessionId === sessionId ? current : { sessionId, messages: [] }
  return {
    // The messages of this session so far ([] for a new session).
    messages(sessionId: string): ConversationMessage[] {
      return current?.sessionId === sessionId ? current.messages : []
    },
    save(sessionId: string, messages: ConversationMessage[]) {
      current = { ...forSession(sessionId), messages }
      persist()
    },
    // What History needs besides the messages, recorded when Live opens.
    describe(sessionId: string, meta: LiveSessionMeta, startedAt: number | null) {
      current = { ...forSession(sessionId), meta, ...(startedAt === null ? {} : { startedAt }) }
      persist()
    },
    peek(): StoredConversation | null {
      return current
    },
    clear() {
      current = null
      persist()
    },
  }
}

export type LiveConversationStore = ReturnType<typeof createLiveConversationStore>

const browserStorage = (): Storage | null => {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

export const liveConversation = createLiveConversationStore(browserStorage())

// The History record for an ended conversation (End, leave, reload or close all save the same way).
export function completedSession({ sessionId, startedAtMs, endedAtMs, messages, meta }: {
  sessionId: string
  startedAtMs: number
  endedAtMs: number
  messages: ConversationMessage[]
  meta: LiveSessionMeta
}): SavedSession {
  const confidences = messages.map(message => message.confidence).filter((c): c is number => typeof c === 'number')
  return {
    id: sessionId,
    sessionName: meta.sessionName.trim() || 'Untitled session',
    conversationType: meta.conversationType,
    startedAt: new Date(startedAtMs).toISOString(),
    endedAt: new Date(endedAtMs).toISOString(),
    durationSeconds: Math.max(0, Math.floor((endedAtMs - startedAtMs) / 1000)),
    messages,
    phrasesUsed: messages.filter(message => message.source === 'phrase').map(message => message.text),
    avgConfidence: confidences.length ? Math.round(confidences.reduce((sum, c) => sum + c, 0) / confidences.length) : null,
    cameraCheck: meta.cameraCheck,
  }
}

// Leaving Live asks first while a conversation is running: any move to another page, unless the
// page itself is ending the conversation (End, or a confirmed leave).
export function shouldGuardLeave({ active, ending, from, to }: { active: boolean; ending: boolean; from: string; to: string }) {
  return active && !ending && from !== to
}

// On app load: a conversation still in storage was never saved (the tab was closed or crashed
// without pagehide). Live can't continue it (Session setup isn't kept across loads), so it is
// saved to History as it stood, ending at its last message.
export function recoverUnsavedConversation(store: LiveConversationStore, save: (session: SavedSession) => void,
  now = Date.now()): SavedSession | null {
  const stored = store.peek()
  if (!stored) return null
  store.clear()
  if (!stored.messages.length) return null
  const times = stored.messages.map(message => Date.parse(message.timestamp)).filter(Number.isFinite)
  const endedAtMs = times.length ? Math.max(...times) : now
  const session = completedSession({
    sessionId: stored.sessionId,
    startedAtMs: Math.min(stored.startedAt ?? endedAtMs, ...times),
    endedAtMs,
    messages: stored.messages,
    meta: stored.meta ?? { sessionName: '', conversationType: 'school', cameraCheck: null },
  })
  save(session)
  return session
}
