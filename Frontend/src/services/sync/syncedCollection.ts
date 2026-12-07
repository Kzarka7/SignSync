// Keeps a localStorage list in step with a backend collection:
//   GET    {base}{path}          -> T[]
//   PUT    {base}{path}/{id}     <- T
//   DELETE {base}{path}/{id}
//   DELETE {base}{path}
// The local copy is what the UI reads, so the app keeps working while the
// backend is down. Writes that fail are remembered in a pending list and
// replayed by sync(). Items the server lacks are uploaded on sync, which is
// also how data saved before the database existed gets migrated.
// No browser globals or import.meta here: callers inject them (testable).

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>
type Fetch = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string; cache?: 'no-store' }) =>
  Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

export interface LocalList<T> {
  read(): T[]
  replace(items: T[]): void
}

export interface SyncedCollectionOptions<T> {
  path: string // e.g. '/sessions'
  pendingKey: string // localStorage key for unsent writes
  idOf: (item: T) => string
  // True when `a` is a newer version of the same record than `b`.
  isNewer: (a: T, b: T) => boolean
  local: LocalList<T>
  baseUrl: () => string
  fetch: Fetch
  storage: Storage | null
  onChange?: () => void
}

interface Pending {
  upserts: string[]
  deletes: string[]
  cleared: boolean
}

export interface SyncResult<T> {
  items: T[]
  online: boolean
}

export function mergeById<T>(local: T[], remote: T[], idOf: (item: T) => string,
  isNewer: (a: T, b: T) => boolean, deleted: ReadonlySet<string>) {
  const remoteById = new Map(remote.map(item => [idOf(item), item]))
  const merged = new Map<string, T>()
  const toUpload: T[] = []
  for (const item of remote) if (!deleted.has(idOf(item))) merged.set(idOf(item), item)
  for (const item of local) {
    const id = idOf(item)
    if (deleted.has(id)) continue
    const server = remoteById.get(id)
    if (!server || isNewer(item, server)) {
      merged.set(id, item)
      toUpload.push(item)
    }
  }
  return { merged: [...merged.values()], toUpload }
}

export function createSyncedCollection<T>(options: SyncedCollectionOptions<T>) {
  const { path, pendingKey, idOf, isNewer, local, storage } = options
  const url = (id?: string) => `${options.baseUrl().replace(/\/+$/, '')}${path}${id === undefined ? '' : `/${encodeURIComponent(id)}`}`
  let syncing: Promise<SyncResult<T>> | null = null

  function readPending(): Pending {
    try {
      const saved = JSON.parse(storage?.getItem(pendingKey) ?? '{}')
      return {
        upserts: Array.isArray(saved?.upserts) ? saved.upserts.filter((id: unknown) => typeof id === 'string') : [],
        deletes: Array.isArray(saved?.deletes) ? saved.deletes.filter((id: unknown) => typeof id === 'string') : [],
        cleared: saved?.cleared === true,
      }
    } catch {
      return { upserts: [], deletes: [], cleared: false }
    }
  }
  function writePending(pending: Pending) {
    try {
      storage?.setItem(pendingKey, JSON.stringify(pending))
    } catch {
      // Storage unavailable: the next sync re-uploads anything missing anyway.
    }
  }
  function markPending(change: (pending: Pending) => void) {
    const pending = readPending()
    change(pending)
    pending.upserts = [...new Set(pending.upserts)]
    pending.deletes = [...new Set(pending.deletes)]
    writePending(pending)
  }

  async function send(method: 'PUT' | 'DELETE', id?: string, item?: T): Promise<boolean> {
    try {
      const response = await options.fetch(url(id), {
        method,
        headers: item === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: item === undefined ? undefined : JSON.stringify(item),
      })
      // 4xx other than 404 will never succeed on retry; drop it rather than loop.
      return response.ok || (response.status >= 400 && response.status < 500)
    } catch {
      return false
    }
  }

  async function upload(item: T) {
    const id = idOf(item)
    if (await send('PUT', id, item)) markPending(p => { p.upserts = p.upserts.filter(x => x !== id) })
    else markPending(p => { p.upserts.push(id); p.deletes = p.deletes.filter(x => x !== id) })
  }

  async function flushPending(): Promise<boolean> {
    let pending = readPending()
    if (pending.cleared) {
      if (!(await send('DELETE'))) return false
      markPending(p => { p.cleared = false })
    }
    for (const id of readPending().deletes) {
      if (!(await send('DELETE', id))) return false
      markPending(p => { p.deletes = p.deletes.filter(x => x !== id) })
    }
    pending = readPending()
    const byId = new Map(local.read().map(item => [idOf(item), item]))
    for (const id of pending.upserts) {
      const item = byId.get(id)
      if (item === undefined) { markPending(p => { p.upserts = p.upserts.filter(x => x !== id) }); continue }
      if (!(await send('PUT', id, item))) return false
      markPending(p => { p.upserts = p.upserts.filter(x => x !== id) })
    }
    return true
  }

  async function runSync(): Promise<SyncResult<T>> {
    if (!(await flushPending())) return { items: local.read(), online: false }
    let remote: T[]
    try {
      const response = await options.fetch(url(), { cache: 'no-store' })
      if (!response.ok) return { items: local.read(), online: false }
      const body = await response.json()
      if (!Array.isArray(body)) return { items: local.read(), online: false }
      remote = body as T[]
    } catch {
      return { items: local.read(), online: false }
    }
    const { merged, toUpload } = mergeById(local.read(), remote, idOf, isNewer, new Set(readPending().deletes))
    local.replace(merged)
    options.onChange?.()
    for (const item of toUpload) await upload(item)
    return { items: local.read(), online: true }
  }

  return {
    // The caller has already updated the local list; this sends it.
    async saved(item: T) {
      options.onChange?.()
      await upload(item)
    },
    async removed(id: string) {
      options.onChange?.()
      markPending(p => { p.upserts = p.upserts.filter(x => x !== id) })
      if (!(await send('DELETE', id))) markPending(p => { p.deletes.push(id) })
    },
    async cleared() {
      options.onChange?.()
      markPending(p => { p.upserts = []; p.deletes = [] })
      if (!(await send('DELETE'))) markPending(p => { p.cleared = true })
    },
    // One sync at a time; concurrent callers share the same run.
    sync(): Promise<SyncResult<T>> {
      syncing ??= runSync().finally(() => { syncing = null })
      return syncing
    },
    pending: readPending,
  }
}
