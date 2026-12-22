// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createDraftStore,
  createMemoryStorage,
  draftKeyOf,
  mergeChanges,
  type DraftStorage,
  type DraftStore,
} from '../../src/ui/draft-store.js'

interface Edit {
  id: string
  text: string
}

const KEY = { origin: 'https://site.test', apiPath: '/api/copy-ink', user: 'Client' }
const keyOf = (edit: Edit): string => edit.id
const edit = (id: string, text = id): Edit => ({ id, text })

const open: Array<DraftStore<Edit>> = []

function makeStore(storage?: DraftStorage, over: { user?: string } = {}): DraftStore<Edit> {
  const store = createDraftStore<Edit>({
    key: { ...KEY, ...over },
    keyOf,
    debounceMs: 5,
    ...(storage ? { storage } : {}),
  })
  open.push(store)
  return store
}

const ids = (store: DraftStore<Edit>): string[] => store.getSnapshot().changes.map(keyOf)

afterEach(() => {
  for (const store of open.splice(0)) store.close()
  vi.unstubAllGlobals()
})

describe('restoring', () => {
  it('brings back changes and the version they were based on', async () => {
    const storage = createMemoryStorage()
    const first = makeStore(storage)
    await first.load()
    first.save([edit('title')], 'abc')
    await first.flush()

    const second = makeStore(storage)
    expect(second.getSnapshot().ready).toBe(false)
    expect(await second.load()).toMatchObject({ changes: [edit('title')], baseSha: 'abc', ready: true, status: 'saved' })
  })

  it('keeps people apart, but not by the case of their login', () => {
    expect(draftKeyOf(KEY)).toBe(draftKeyOf({ ...KEY, user: 'client' }))
    expect(draftKeyOf(KEY)).not.toBe(draftKeyOf({ ...KEY, user: 'someone' }))
    expect(draftKeyOf(KEY)).not.toBe(draftKeyOf({ ...KEY, apiPath: '/other' }))
  })

  it('keeps an edit made before the stored ones have arrived', async () => {
    const storage = createMemoryStorage()
    const first = makeStore(storage)
    first.save([edit('old')])
    await first.flush()

    const second = makeStore(storage)
    second.save([edit('new')])
    await second.load()

    expect(ids(second)).toEqual(['old', 'new'])
  })

  it('ignores records it does not understand', async () => {
    const storage = createMemoryStorage()
    for (const junk of ['text', { version: 0, changes: [edit('a')] }, { version: 1, changes: 'x' }]) {
      await storage.put(draftKeyOf(KEY), junk)
      const store = makeStore(storage)
      expect((await store.load()).changes).toEqual([])
    }
  })

  it('leaves a newer version alone and admits it cannot save', async () => {
    const storage = createMemoryStorage()
    const newer = { version: 99, revision: 'x', changes: [edit('future')], baseSha: null }
    await storage.put(draftKeyOf(KEY), newer)

    const store = makeStore(storage)
    await store.load()
    store.save([edit('mine')])
    await store.flush()

    expect(await storage.read(draftKeyOf(KEY))).toBe(newer)
    expect(store.getSnapshot()).toMatchObject({ changes: [edit('mine')], status: 'unsaved' })
  })
})

describe('status', () => {
  it('goes from saving to saved', async () => {
    const store = makeStore(createMemoryStorage())
    await store.load()
    const seen: string[] = []
    store.subscribe(() => seen.push(store.getSnapshot().status))

    store.save([edit('a')])
    await store.flush()

    expect(seen).toEqual(['saving', 'saved'])
  })

  it('works in memory without IndexedDB, and says so once there is something to lose', async () => {
    vi.stubGlobal('indexedDB', undefined)
    const store = makeStore()
    expect((await store.load()).status).toBe('saved')

    store.save([edit('a')])
    await store.flush()
    expect(store.getSnapshot()).toMatchObject({ changes: [edit('a')], status: 'unsaved' })
  })

  it('survives a full disk and saves on the next edit', async () => {
    const memory = createMemoryStorage()
    let full = true
    const store = makeStore({
      ...memory,
      update: (key, change) => (full ? Promise.reject(new Error('Quota')) : memory.update(key, change)),
    })
    await store.load()
    store.save([edit('a')])
    await store.flush()
    expect(store.getSnapshot()).toMatchObject({ changes: [edit('a')], status: 'unsaved' })

    full = false
    store.save([edit('a'), edit('b')])
    await store.flush()
    expect(store.getSnapshot().status).toBe('saved')
  })

  it('writes at once when the page goes away', async () => {
    const storage = createMemoryStorage()
    const store = createDraftStore<Edit>({ key: KEY, keyOf, debounceMs: 60_000, storage })
    open.push(store)
    await store.load()
    store.save([edit('a')])
    window.dispatchEvent(new Event('pagehide'))

    await vi.waitFor(async () => {
      expect(await storage.read(draftKeyOf(KEY))).toMatchObject({ changes: [edit('a')] })
    })
  })
})

describe('a page that goes away before the database is done', () => {
  /** Reads work, and no write ever finishes. */
  const cutShort = (memory: DraftStorage): DraftStorage => ({
    ...memory,
    update: () => new Promise(() => {}),
    put: () => new Promise(() => {}),
  })
  const notes = (): string[] => Object.keys(localStorage)

  afterEach(() => localStorage.clear())

  it('brings the last edits back, stores them and tidies up', async () => {
    const memory = createMemoryStorage()
    const before = makeStore(memory)
    await before.load()
    before.save([edit('kept'), edit('title', 'old'), edit('undone')])
    await before.flush()

    const leaving = makeStore(cutShort(memory))
    await leaving.load()
    leaving.save([edit('kept'), edit('title', 'new')])
    window.dispatchEvent(new Event('pagehide'))
    // Only what differs, or a stored image would not fit.
    expect(localStorage.getItem(notes()[0]!)).not.toContain('kept')

    const next = makeStore(memory)
    const restored = vi.fn()
    next.onRestore(restored)
    await next.load()
    expect(next.getSnapshot().changes).toEqual([edit('kept'), edit('title', 'new')])
    expect(restored).toHaveBeenCalled()

    await vi.waitFor(() => expect(notes()).toEqual([]))
    expect(await memory.read(draftKeyOf(KEY))).toMatchObject({ changes: [edit('kept'), edit('title', 'new')] })
  })

  it('keeps what another tab stored in the meantime', async () => {
    const memory = createMemoryStorage()
    const leaving = makeStore(cutShort(memory))
    await leaving.load()
    leaving.save([edit('mine')])
    window.dispatchEvent(new Event('pagehide'))
    await memory.put(draftKeyOf(KEY), { version: 1, revision: 'x', updatedAt: 0, changes: [edit('theirs')], baseSha: null })

    const next = makeStore(memory)
    await next.load()
    expect(ids(next).sort()).toEqual(['mine', 'theirs'])
  })

  it('leaves another person’s note alone, and survives one it cannot read', async () => {
    const memory = createMemoryStorage()
    const leaving = makeStore(cutShort(memory))
    await leaving.load()
    leaving.save([edit('mine')])
    window.dispatchEvent(new Event('pagehide'))

    const other = makeStore(memory, { user: 'someone-else' })
    await other.load()
    expect(ids(other)).toEqual([])
    expect(notes()).toHaveLength(1)

    localStorage.setItem(notes()[0]!, '{broken')
    const next = makeStore(memory)
    await next.load()
    expect(ids(next)).toEqual([])
    expect(notes()).toEqual([])
  })
})

describe('several tabs', () => {
  it('shows another tab’s edits without answering them', async () => {
    const memory = createMemoryStorage()
    const update = vi.fn(memory.update)
    const storage = { ...memory, update } as DraftStorage
    const [a, b] = [makeStore(storage), makeStore(storage)]
    await Promise.all([a.load(), b.load()])
    // What a real consumer does: load the list, which reports a change, which saves.
    b.onRestore(({ changes }) => b.save(changes.map((change) => ({ ...change }))))

    a.save([edit('title')])
    await vi.waitFor(() => expect(ids(b)).toEqual(['title']))
    await new Promise((resolve) => setTimeout(resolve, 40))

    expect(update).toHaveBeenCalledTimes(1)
  })

  it('keeps both when two tabs save at the same time', async () => {
    const storage = createMemoryStorage()
    const [a, b] = [makeStore(storage), makeStore(storage)]
    await Promise.all([a.load(), b.load()])

    a.save([edit('left')])
    b.save([edit('right')])
    await Promise.all([a.flush(), b.flush()])

    await vi.waitFor(() => {
      expect(ids(a).sort()).toEqual(['left', 'right'])
      expect(ids(b).sort()).toEqual(['left', 'right'])
    })
  })

  it('clears what was published but not what another tab adds meanwhile', async () => {
    const storage = createMemoryStorage()
    const [a, b] = [makeStore(storage), makeStore(storage)]
    await Promise.all([a.load(), b.load()])
    a.save([edit('published')])
    await vi.waitFor(() => expect(ids(b)).toEqual(['published']))

    a.clear('next')
    b.save([...b.getSnapshot().changes, edit('later')])
    await Promise.all([a.flush(), b.flush()])

    await vi.waitFor(() => {
      expect(ids(a)).toEqual(['later'])
      expect(b.getSnapshot()).toMatchObject({ changes: [edit('later')], baseSha: 'next' })
    })
  })

  it('writes everything again after the browser data was cleared', async () => {
    const storage = createMemoryStorage()
    const store = makeStore(storage)
    await store.load()
    store.save([edit('a')])
    await store.flush()

    await storage.put(draftKeyOf(KEY), undefined)
    store.save([edit('a'), edit('b')])
    await store.flush()

    expect(ids(store)).toEqual(['a', 'b'])
    expect(await storage.read(draftKeyOf(KEY))).toMatchObject({ changes: [edit('a'), edit('b')] })
  })
})

describe('mergeChanges', () => {
  it('takes the other side’s work except where this side changed something', () => {
    const base = [edit('both'), edit('gone'), edit('mine')]
    const mine = [edit('both'), edit('mine', 'new')]
    const theirs = [edit('both', 'theirs'), edit('gone'), edit('mine', 'older'), edit('added')]

    expect(mergeChanges(base, mine, theirs, keyOf)).toEqual([
      edit('both', 'theirs'),
      edit('mine', 'new'),
      edit('added'),
    ])
  })
})
