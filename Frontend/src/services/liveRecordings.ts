// Developer mode: the latest recognition run of each ended conversation (hand and body points, no video), kept in this
// browser's IndexedDB so History can export it like Live's top bar. Never sent to the server. A recording goes when its
// session is deleted, here or through sync, and only the newest KEEP stay (a run can be over 20 MB).
const DATABASE = 'signsync-live-recordings'
const STORE = 'recordings'
export const KEEP = 20

type Report = { summary: { frameCount: number } }
interface Row { id: string; savedAt: number; report: string }

let connection: Promise<IDBDatabase> | undefined
function open(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB is unavailable in this browser')); return }
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('savedAt', 'savedAt')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); connection = undefined }
      resolve(request.result)
    }
  }).catch(error => { connection = undefined; throw error })
  return connection
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const request = work(tx.objectStore(STORE))
    tx.oncomplete = () => resolve(request ? request.result : undefined)
    tx.onabort = () => reject(tx.error ?? new Error('The recording could not be stored'))
  })
}

// Walks newest first by key only, so large recordings are not read back.
function removeWhere(store: IDBObjectStore, remove: (id: string, newerCount: number) => boolean) {
  let index = 0
  const cursor = store.index('savedAt').openKeyCursor(null, 'prev')
  cursor.onsuccess = () => {
    const at = cursor.result
    if (!at) return
    const id = String(at.primaryKey)
    if (remove(id, index++)) store.delete(id)
    at.continue()
  }
}

export const saveLiveRecording = (sessionId: string, report: Report, savedAt = Date.now()) => {
  const row: Row = { id: sessionId, savedAt, report: JSON.stringify(report) }
  return run('readwrite', store => {
    store.put(row)
    removeWhere(store, (_id, newer) => newer >= KEEP)
  })
}

export async function getLiveRecording(sessionId: string): Promise<Report | null> {
  const row = await run<Row | undefined>('readonly', store => store.get(sessionId))
  return row ? JSON.parse(row.report) as Report : null
}

export const deleteLiveRecording = (sessionId: string) => run('readwrite', store => { store.delete(sessionId) })
export const clearLiveRecordings = () => run('readwrite', store => { store.clear() })
// Drops recordings whose session is no longer in History.
export const pruneLiveRecordings = (sessionIds: Set<string>) =>
  run('readwrite', store => removeWhere(store, id => !sessionIds.has(id)))
