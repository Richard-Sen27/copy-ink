/**
 * Keeps what a client has changed but not published, so that closing a tab,
 * following a link or a crash never costs them work.
 *
 * Knows nothing about what a change is beyond how to tell two apart. Two tabs
 * editing different fields end up with both edits: every write is a merge
 * inside one storage transaction, never a blind overwrite.
 */
export interface DraftKey {
  /** Defaults to this page's origin. */
  readonly origin?: string
  readonly apiPath: string
  readonly user: string
}

export interface DraftRecord<C> {
  readonly version: number
  /** Differs after every write, whoever made it. */
  readonly revision: string
  readonly updatedAt: number
  readonly changes: readonly C[]
  readonly baseSha: string | null
}

export interface DraftStorage {
  read: (key: string) => Promise<unknown>
  /** Reads and writes in one transaction: no other tab gets in between. */
  update: <T>(key: string, change: (current: unknown) => T) => Promise<T>
  /** Starts a write without reading first, for when the page is going away. */
  put: (key: string, record: unknown) => Promise<void>
  close: () => void
}

/**
 * - `saved`: closing the tab now loses nothing.
 * - `saving`: a write is due or under way.
 * - `unsaved`: changes exist only in this tab; warn before leaving.
 */
export type DraftStatus = 'saved' | 'saving' | 'unsaved'

export interface DraftSnapshot<C> {
  readonly changes: readonly C[]
  readonly baseSha: string | null
  readonly status: DraftStatus
  /** False until what was stored has been read. Render no "0 changes" before. */
  readonly ready: boolean
}

export interface DraftStoreOptions<C> {
  readonly key: DraftKey
  /** Identity of a change; a later one with the same key replaces it. */
  readonly keyOf: (change: C) => string
  /** Drops stored changes this version cannot read. Defaults to keeping objects. */
  readonly isChange?: (value: unknown) => value is C
  readonly debounceMs?: number
  /** Injected in tests. Defaults to IndexedDB, then to memory. */
  readonly storage?: DraftStorage
}

export interface DraftStore<C> {
  /** Reads what was stored. Safe to call more than once. */
  load: () => Promise<DraftSnapshot<C>>
  /** Replaces the list of pending changes, and writes it shortly after. */
  save: (changes: readonly C[], baseSha?: string | null) => void
  /** Forgets everything pending, e.g. after publishing. */
  clear: (baseSha?: string | null) => void
  /** Resolves once everything saved so far is stored, or has failed to be. */
  flush: () => Promise<void>
  /** With `getSnapshot`, fits `useSyncExternalStore`. */
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => DraftSnapshot<C>
  /** Called when the list changed for a reason other than `save` in this tab. */
  onRestore: (listener: (snapshot: DraftSnapshot<C>) => void) => () => void
  close: () => void
}

export const DRAFT_VERSION = 1

const DATABASE = 'copy-ink'
const STORE = 'drafts'
const OPEN_TIMEOUT_MS = 3000

export function draftKeyOf(key: DraftKey): string {
  const origin = key.origin ?? globalThis.location?.origin ?? ''
  return JSON.stringify([origin, key.apiPath, key.user.toLowerCase()])
}

export function createMemoryStorage(): DraftStorage {
  const records = new Map<string, unknown>()

  return {
    read: async (key) => records.get(key),
    update: async (key, change) => {
      const next = change(records.get(key))
      records.set(key, next)
      return next
    },
    put: async (key, record) => void records.set(key, record),
    close: () => {},
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    // Some browsers have left this request pending forever; editing must not wait.
    const timer = setTimeout(() => reject(new Error('Storage did not open.')), OPEN_TIMEOUT_MS)

    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onerror = () => {
      clearTimeout(timer)
      reject(request.error)
    }
    request.onsuccess = () => {
      clearTimeout(timer)
      // Another tab upgrading would otherwise wait for this one to close.
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
  })
}

/** Rejects when the browser has no usable storage, as in some private modes. */
export async function createIndexedDbStorage(): Promise<DraftStorage> {
  if (typeof indexedDB === 'undefined') throw new Error('No IndexedDB.')
  const database = await openDatabase()

  const run = <T>(
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore, done: (value: T) => void, fail: (cause: unknown) => void) => void,
  ): Promise<T> =>
    new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      let result: T
      // Not on the request's success: only a completed transaction is on disk.
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(transaction.error ?? new Error('Storage failed.'))
      transaction.onerror = () => reject(transaction.error)
      work(
        transaction.objectStore(STORE),
        (value) => {
          result = value
        },
        (cause) => {
          reject(cause)
          transaction.abort()
        },
      )
    })

  return {
    read: (key) =>
      run<unknown>('readonly', (store, done) => {
        const request = store.get(key)
        request.onsuccess = () => done(request.result)
      }),
    update: <T>(key: string, change: (current: unknown) => T) =>
      run<T>('readwrite', (store, done, fail) => {
        const request = store.get(key)
        request.onsuccess = () => {
          try {
            const next = change(request.result)
            store.put(next, key)
            done(next)
          } catch (cause) {
            fail(cause)
          }
        }
      }),
    put: (key, record) =>
      run<void>('readwrite', (store) => {
        store.put(record, key)
        store.transaction.commit?.()
      }),
    close: () => database.close(),
  }
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false

  const left = Object.keys(a)
  return (
    left.length === Object.keys(b).length &&
    left.every((key) =>
      sameValue((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    )
  )
}

/**
 * Applies what this tab did since `base` on top of `theirs`. Whatever this tab
 * did not touch is taken as the other tab left it.
 */
export function mergeChanges<C>(
  base: readonly C[],
  mine: readonly C[],
  theirs: readonly C[],
  keyOf: (change: C) => string,
): readonly C[] {
  if (sameValue(base, theirs)) return mine

  const before = new Map(base.map((change) => [keyOf(change), change]))
  const after = new Map(mine.map((change) => [keyOf(change), change]))
  const result = new Map(theirs.map((change) => [keyOf(change), change]))

  for (const key of before.keys()) if (!after.has(key)) result.delete(key)
  for (const [key, change] of after) if (!sameValue(before.get(key), change)) result.set(key, change)

  return [...result.values()]
}

interface Stored<C> {
  readonly changes: readonly C[]
  readonly baseSha: string | null
  readonly revision: string
}

/**
 * What a tab had not stored yet when its page went away. Browsers cancel a
 * database write that is under way at that moment, but not this one, which is
 * done before the page can go. Holds only what differs, so an image that is
 * long since stored does not have to fit in here again.
 */
interface Parting<C> {
  readonly version: number
  readonly base: readonly C[]
  readonly changes: readonly C[]
  /** Only when it differs from what was stored. */
  readonly baseSha?: string | null
}

const PARTING = 'copy-ink:parting:'

/** A newer version of the editor wrote this. Ours must leave it alone. */
class NewerDraft extends Error {}

export function createDraftStore<C>(options: DraftStoreOptions<C>): DraftStore<C> {
  const { keyOf, debounceMs = 250 } = options
  const key = draftKeyOf(options.key)
  const isChange =
    options.isChange ?? ((value: unknown): value is C => typeof value === 'object' && value !== null)

  const listeners = new Set<() => void>()
  const restoreListeners = new Set<(snapshot: DraftSnapshot<C>) => void>()
  const tab = Math.random().toString(36).slice(2)
  let writes = 0

  let snapshot: DraftSnapshot<C> = { changes: [], baseSha: null, status: 'saved', ready: false }
  /** What storage held when this tab last looked; the base for merging. */
  let synced: Stored<C> = { changes: [], baseSha: null, revision: '' }

  let storage: Promise<DraftStorage> | null = null
  /** True once changes live in this tab only. */
  let volatile = false
  let timer: ReturnType<typeof setTimeout> | null = null
  /** Reads and writes run one after another, so each sees the last one's result. */
  let queue: Promise<void> = Promise.resolve()
  let loading: Promise<DraftSnapshot<C>> | null = null
  let closed = false

  const openStorage = (): Promise<DraftStorage> => {
    storage ??= options.storage
      ? Promise.resolve(options.storage)
      : createIndexedDbStorage().catch(() => {
          volatile = true
          return createMemoryStorage()
        })
    return storage
  }

  const publish = (next: Partial<DraftSnapshot<C>>): void => {
    const merged = { ...snapshot, ...next }
    if (
      merged.changes === snapshot.changes &&
      merged.baseSha === snapshot.baseSha &&
      merged.status === snapshot.status &&
      merged.ready === snapshot.ready
    ) {
      return
    }
    snapshot = merged
    for (const listener of listeners) listener()
  }

  const parse = (raw: unknown): Stored<C> => {
    const empty: Stored<C> = { changes: [], baseSha: null, revision: '' }
    if (typeof raw !== 'object' || raw === null) return empty

    const record = raw as Partial<DraftRecord<C>>
    if (typeof record.version === 'number' && record.version > DRAFT_VERSION) throw new NewerDraft()
    if (record.version !== DRAFT_VERSION || !Array.isArray(record.changes)) return empty

    return {
      changes: record.changes.filter((change) => isChange(change)),
      baseSha: typeof record.baseSha === 'string' ? record.baseSha : null,
      revision: String(record.revision ?? ''),
    }
  }

  const settled = (): DraftStatus => (volatile && snapshot.changes.length > 0 ? 'unsaved' : 'saved')
  const isDirty = (): boolean =>
    snapshot.baseSha !== synced.baseSha || !sameValue(snapshot.changes, synced.changes)

  const recordOf = (changes: readonly C[], baseSha: string | null): DraftRecord<C> => ({
    version: DRAFT_VERSION,
    revision: `${tab}:${(writes += 1)}`,
    updatedAt: Date.now(),
    changes,
    baseSha,
  })

  /** Combines the stored list with this tab's edits, and tells whoever shows it. */
  const absorb = (theirs: Stored<C>): void => {
    if (theirs.revision === synced.revision) return

    // Nothing stored where there used to be: the browser's data was cleared,
    // which is no reason to throw away what is on screen. Write it all again.
    if (theirs.revision === '') {
      synced = theirs
      return
    }

    const changes = mergeChanges(synced.changes, snapshot.changes, theirs.changes, keyOf)
    const baseSha = snapshot.baseSha !== synced.baseSha ? snapshot.baseSha : theirs.baseSha
    synced = theirs

    if (sameValue(changes, snapshot.changes) && baseSha === snapshot.baseSha) return
    publish({ changes, baseSha })
    for (const listener of restoreListeners) listener(snapshot)
  }

  const partingPrefix = `${PARTING}${key}:`

  const leavePartingNote = (): void => {
    const before = new Map(synced.changes.map((change) => [keyOf(change), change]))
    const after = new Map(snapshot.changes.map((change) => [keyOf(change), change]))
    const differs = (change: C): boolean =>
      !sameValue(before.get(keyOf(change)), after.get(keyOf(change)))

    const note: Parting<C> = {
      version: DRAFT_VERSION,
      base: synced.changes.filter(differs),
      changes: snapshot.changes.filter(differs),
      ...(snapshot.baseSha === synced.baseSha ? {} : { baseSha: snapshot.baseSha }),
    }
    try {
      localStorage.setItem(partingPrefix + tab, JSON.stringify(note))
    } catch {
      // No room or no permission. The write to the database may still make it.
    }
  }

  const partingNotes = (): string[] => {
    try {
      return Object.keys(localStorage).filter((name) => name.startsWith(partingPrefix))
    } catch {
      return []
    }
  }

  const dropPartingNotes = (names: readonly string[]): void => {
    try {
      for (const name of names) localStorage.removeItem(name)
    } catch {
      // Could not be read either, then.
    }
  }

  /** Applies what tabs left behind. The notes go once the result is stored. */
  const adoptPartingNotes = (): readonly string[] => {
    const names = partingNotes()
    let { changes, baseSha } = snapshot

    for (const name of names) {
      try {
        const note = JSON.parse(localStorage.getItem(name) ?? 'null') as Partial<Parting<C>> | null
        if (note?.version !== DRAFT_VERSION || !Array.isArray(note.base) || !Array.isArray(note.changes)) continue
        changes = mergeChanges<C>(note.base.filter(isChange), note.changes.filter(isChange), changes, keyOf)
        if (note.baseSha !== undefined) baseSha = note.baseSha
      } catch {
        // Not something to be read, now or later.
      }
    }

    if (!sameValue(changes, snapshot.changes) || baseSha !== snapshot.baseSha) {
      publish({ changes, baseSha })
      for (const listener of restoreListeners) listener(snapshot)
    }
    return names
  }

  let channel: BroadcastChannel | null = null

  const enqueue = (work: (storage: DraftStorage) => Promise<void>): Promise<void> => {
    queue = queue.then(async () => {
      try {
        await work(await openStorage())
      } catch (cause) {
        // Out of space, or storage taken away mid-session. The changes are
        // still in memory and the next edit tries again.
        if (cause instanceof NewerDraft) volatile = true
        publish({ status: snapshot.changes.length > 0 ? 'unsaved' : 'saved' })
      }
    })
    return queue
  }

  const pull = (): Promise<void> =>
    enqueue(async (store) => {
      absorb(parse(await store.read(key)))
      const notes = volatile ? [] : adoptPartingNotes()
      if (isDirty()) schedule()
      else dropPartingNotes(notes)
    })

  const write = (): Promise<void> =>
    enqueue(async (store) => {
      if (!isDirty()) {
        if (timer === null) publish({ status: settled() })
        return
      }

      let written: DraftRecord<C> | null = null
      let notes: readonly string[] = []
      await store.update(key, (raw) => {
        absorb(parse(raw))
        if (!volatile) notes = adoptPartingNotes()
        written = recordOf(snapshot.changes, snapshot.baseSha)
        return written
      })

      synced = written!
      dropPartingNotes(notes)
      // Tells other tabs to look, not what to do: the record is the truth. A
      // tab that only reads never announces, so there is nothing to echo.
      channel?.postMessage(synced.revision)
      // An edit made during the write has its own timer, and its own turn.
      if (timer === null) publish({ status: settled() })
    })

  function schedule(): void {
    if (closed) return
    if (timer !== null) clearTimeout(timer)
    publish({ status: volatile ? settled() : 'saving' })
    timer = setTimeout(() => {
      timer = null
      void write()
    }, debounceMs)
  }

  const flush = (): Promise<void> => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    return write()
  }

  /**
   * The page may be gone before a read comes back, so this writes at once, and
   * leaves a note in case even that is too late.
   * Other tabs announce their writes, which makes `synced` current enough here.
   */
  const onPageHide = (): void => {
    if (!snapshot.ready || !isDirty()) return
    if (!volatile) leavePartingNote()
    const record = recordOf(snapshot.changes, snapshot.baseSha)
    void storage?.then(async (store) => {
      await store.put(key, record)
      synced = record
      dropPartingNotes([partingPrefix + tab])
      channel?.postMessage(record.revision)
    }).catch(() => {})
  }

  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden' && timer !== null) void flush()
  }

  // Back from the browser's page cache, where no messages were delivered.
  const onPageShow = (event: PageTransitionEvent): void => {
    if (event.persisted) void pull()
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)
    document.addEventListener('visibilitychange', onVisibility)
  }

  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(`copy-ink:drafts:${key}`)
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data !== synced.revision && !volatile && !closed) void pull()
    }
  }

  const save = (changes: readonly C[], baseSha: string | null = snapshot.baseSha): void => {
    if (baseSha === snapshot.baseSha && sameValue(changes, snapshot.changes)) return
    // Together, so nobody ever sees the new list labelled as already saved.
    publish({ changes, baseSha, status: volatile && changes.length > 0 ? 'unsaved' : 'saving' })
    schedule()
  }

  return {
    load: () => {
      loading ??= pull().then(() => {
        publish({ ready: true })
        return snapshot
      })
      return loading
    },
    save,
    clear: (baseSha) => save([], baseSha),
    flush,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot: () => snapshot,
    onRestore: (listener) => {
      restoreListeners.add(listener)
      return () => restoreListeners.delete(listener)
    },
    close: () => {
      if (closed) return
      // Whatever is still waiting gets written before the door shuts.
      void flush().then(async () => {
        channel?.close()
        ;(await storage)?.close()
      })
      closed = true
      listeners.clear()
      restoreListeners.clear()

      if (typeof window === 'undefined') return
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
      document.removeEventListener('visibilitychange', onVisibility)
    },
  }
}
