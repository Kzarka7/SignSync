// "Privacy and your data": what SignSync keeps, a copy of it, and deleting it.
// Kept free of app imports so tests can run it with fake storage and fetch;
// the Privacy page passes the real ones (see pages/PrivacyPage.tsx).

type KeyValueStore = Pick<Storage, 'getItem' | 'removeItem'>
type Fetch = (input: string, init?: { method?: string }) => Promise<{ ok: boolean; json(): Promise<unknown> }>

// Conversation records: History, sign corrections and the session in progress.
// The sync queues (…-pending) are left to historySync, which uses them to
// delete from the server later when it is offline now.
export const CONVERSATION_KEYS = [
  'daloy:session-history',
  'daloy:sign-corrections',
  'daloy:session-id',
  'daloy:session-started-at',
] as const

// Settings and learning progress on this browser.
export const PREFERENCE_KEYS = [
  'daloy:app-settings',
  'daloy:sidebar-collapsed',
  'daloy:learn-progress',
  'signsync.recognitionSettings',
  'signsync.speechOutputSettings',
] as const

export interface StoredCounts {
  sessions: number
  corrections: number
  // Server only: database backup copies (app/backup.py).
  backups?: number
}

const parseList = (raw: string | null) => {
  try {
    const value = raw ? JSON.parse(raw) : []
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

const parseObject = (raw: string | null) => {
  try {
    const value = raw ? JSON.parse(raw) : null
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

export function localCounts(storage: KeyValueStore): StoredCounts {
  return {
    sessions: parseList(storage.getItem('daloy:session-history')).length,
    corrections: parseList(storage.getItem('daloy:sign-corrections')).length,
  }
}

// Server copy (SQLite on the PC running the backend). null = server not reachable.
export async function serverCounts(baseUrl: string, fetcher: Fetch): Promise<StoredCounts | null> {
  try {
    const response = await fetcher(`${baseUrl}/data`)
    if (!response.ok) return null
    const body = await response.json() as Partial<StoredCounts>
    if (typeof body.sessions !== 'number' || typeof body.corrections !== 'number') return null
    return typeof body.backups === 'number'
      ? { sessions: body.sessions, corrections: body.corrections, backups: body.backups }
      : { sessions: body.sessions, corrections: body.corrections }
  } catch {
    return null
  }
}

// Everything SignSync keeps about the user in this browser, as one JSON file.
export function exportMyData(storage: KeyValueStore, now = new Date()) {
  const settings: Record<string, unknown> = {}
  for (const key of PREFERENCE_KEYS) {
    const raw = storage.getItem(key)
    if (raw !== null) settings[key] = parseObject(raw) ?? raw
  }
  return {
    schema: 'signsync-my-data/v1',
    exportedAt: now.toISOString(),
    sessions: parseList(storage.getItem('daloy:session-history')),
    signCorrections: parseList(storage.getItem('daloy:sign-corrections')),
    settings,
  }
}

export interface DeleteConversationResult {
  // 'deleted': the server confirmed; 'pending': it was not reachable and
  // the delete is queued until it is (History sync retries it).
  server: 'deleted' | 'pending'
}

// clearSynced clears History and corrections here and queues the server
// delete; the DELETE /data call then removes both tables at once and compacts
// the database file, and tells us whether the server really did it.
export async function deleteConversationData(deps: {
  storage: KeyValueStore
  clearSynced: () => void
  baseUrl: string
  fetch: Fetch
}): Promise<DeleteConversationResult> {
  deps.clearSynced()
  for (const key of CONVERSATION_KEYS) deps.storage.removeItem(key)
  try {
    const response = await deps.fetch(`${deps.baseUrl}/data`, { method: 'DELETE' })
    return { server: response.ok ? 'deleted' : 'pending' }
  } catch {
    return { server: 'pending' }
  }
}

export function resetPreferences(storage: KeyValueStore) {
  for (const key of PREFERENCE_KEYS) storage.removeItem(key)
}
