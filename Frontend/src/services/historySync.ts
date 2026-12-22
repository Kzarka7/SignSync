import { API_BASE_URL } from './api/client'
import { createSyncedCollection } from './sync/syncedCollection'
import * as history from './sessionHistoryStorage'
import * as corrections from './signCorrections'
import { clearLiveRecordings, deleteLiveRecording, pruneLiveRecordings } from './liveRecordings'
import type { SavedSession } from '../types/session'
import type { SignCorrection } from './signCorrections'

// History and sign corrections, saved locally first and synced to the
// backend's SQLite store (/api/sessions, /api/corrections). Pages read the
// local copy and re-read when HISTORY_CHANGED / CORRECTIONS_CHANGED fires.
export const HISTORY_CHANGED = 'daloy:history-changed'
export const CORRECTIONS_CHANGED = 'daloy:corrections-changed'

const notify = (event: string) => () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(event))
}
const browserStorage = () => {
  try { return localStorage } catch { return null }
}
const browserFetch = (input: string, init?: Parameters<typeof fetch>[1]) => fetch(input, init)

const sessions = createSyncedCollection<SavedSession>({
  path: '/sessions',
  pendingKey: 'daloy:session-history-pending',
  idOf: s => s.id,
  isNewer: (a, b) => new Date(a.endedAt).getTime() > new Date(b.endedAt).getTime(),
  local: { read: history.getSessions, replace: history.replaceSessions },
  baseUrl: () => API_BASE_URL,
  fetch: browserFetch,
  storage: browserStorage(),
  onChange: () => {
    notify(HISTORY_CHANGED)()
    // A session deleted elsewhere takes its Developer mode recording with it.
    pruneLiveRecordings(new Set(history.getSessions().map(s => s.id))).catch(() => {})
  },
})

const correctionSync = createSyncedCollection<SignCorrection>({
  path: '/corrections',
  pendingKey: 'daloy:sign-corrections-pending',
  idOf: c => c.messageId,
  isNewer: (a, b) => new Date(a.correctedAt).getTime() > new Date(b.correctedAt).getTime(),
  local: { read: () => corrections.getCorrections(), replace: items => corrections.replaceCorrections(items) },
  baseUrl: () => API_BASE_URL,
  fetch: browserFetch,
  storage: browserStorage(),
  onChange: notify(CORRECTIONS_CHANGED),
})

export function saveSessionSynced(session: SavedSession) {
  history.saveSession(session)
  void sessions.saved(session)
}

export function deleteSessionSynced(id: string) {
  history.deleteSession(id)
  deleteLiveRecording(id).catch(() => {})
  void sessions.removed(id)
}

export function clearSessionsSynced() {
  history.clearSessions()
  clearLiveRecordings().catch(() => {})
  void sessions.cleared()
}

// Same rules as saveCorrection: correcting back to the model's guess removes it.
export function saveCorrectionSynced(correction: SignCorrection) {
  corrections.saveCorrection(correction)
  if (corrections.correctionUnchanged(correction)) void correctionSync.removed(correction.messageId)
  else void correctionSync.saved(correction)
}

export function clearCorrectionsSynced() {
  corrections.clearCorrections()
  void correctionSync.cleared()
}

export const syncSessionHistory = () => sessions.sync()
export const syncCorrections = () => correctionSync.sync()

export async function syncAll() {
  const [history, saved] = await Promise.all([sessions.sync(), correctionSync.sync()])
  return { online: history.online && saved.online }
}
