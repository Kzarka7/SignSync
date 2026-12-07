import { useEffect, useState } from 'react'
import { getSessions } from '../services/sessionHistoryStorage'
import { getCorrections } from '../services/signCorrections'
import { CORRECTIONS_CHANGED, HISTORY_CHANGED, syncCorrections, syncSessionHistory } from '../services/historySync'

// Reads the local copy at once, re-reads whenever a save, delete or sync
// changes it, and starts a background sync with the backend on mount.
function useSyncedList<T>(read: () => T[], event: string, sync: () => Promise<unknown>) {
  const [items, setItems] = useState<T[]>(read)
  useEffect(() => {
    const refresh = () => setItems(read())
    window.addEventListener(event, refresh)
    void sync().then(refresh)
    return () => window.removeEventListener(event, refresh)
  }, [read, event, sync])
  return items
}

export const useSessionHistory = () => useSyncedList(getSessions, HISTORY_CHANGED, syncSessionHistory)
export const useSignCorrections = () => useSyncedList(getCorrectionsNoArgs, CORRECTIONS_CHANGED, syncCorrections)

function getCorrectionsNoArgs() {
  return getCorrections()
}
