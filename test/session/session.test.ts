// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { EditorSession } from '../../src/editor/session/index.js'
import type { StudioCollection } from '../../src/editor/types.js'
import { createMemoryStorage } from '../../src/ui/index.js'
import { fakeApi, openSession, picture, staleBase, studioIndex } from '../helpers/session.js'

const title = { scope: '', locale: 'en', field: 'hero.title', schema: { type: 'text' } } as const
const setTitle = (session: EditorSession, after: string) => session.setValue({ ...title, before: 'Hello world', after })
const image = (src: string, alt = '') => ({ _type: 'image', src, alt, width: 1, height: 1 })

describe('pending changes', () => {
  it('come back on the next visit, images included', async () => {
    const storage = createMemoryStorage()
    const first = await openSession({ storage })
    setTitle(first, 'Hi')
    first.fieldContext('', 'en').onUpload(picture('new.png'))
    first.setValue({ scope: '', locale: 'en', field: 'hero.image', before: image('old.png'), after: image('new.png'), schema: { type: 'image' } })
    await vi.waitFor(() => expect(first.getState().saveStatus).toBe('saved'))
    first.close()

    const second = await openSession({ storage })
    expect(second.getState().count).toBe(2)
    expect(second.valueOf('', 'en', 'hero.title')).toBe('Hi')
    expect(second.fieldContext('', 'en').imageUrl('new.png')).toMatch(/^data:image\/png/)
    second.close()
  })

  it('judges every edit by the value first seen, and forgets one that is taken back', async () => {
    const session = await openSession()
    setTitle(session, 'Hi')
    session.setValue({ ...title, before: 'Hi', after: 'Hey' })
    expect(session.getState().changes).toMatchObject([{ before: 'Hello world', after: 'Hey' }])

    setTitle(session, 'Hello world')
    expect(session.getState().count).toBe(0)
  })

  it('undoes one change without touching what came after', async () => {
    const session = await openSession()
    setTitle(session, 'Hi')
    const restore = session.revert(session.getState().changes[0]!)
    session.setHidden('posts', 'en', 'first', true)
    expect(session.getState().count).toBe(1)

    restore()
    expect(session.getState().count).toBe(2)
    expect(session.valueOf('', 'en', 'hero.title')).toBe('Hi')
  })
})

describe('images', () => {
  it('sends an unchanged picture without a file, and a new one with it', async () => {
    const session = await openSession()
    const edit = { scope: '', locale: 'en', field: 'hero.image', before: image('old.png', 'Old'), schema: { type: 'image' } } as const

    session.setValue({ ...edit, after: image('old.png', 'Better') })
    expect(session.getState().changes).toMatchObject([{ kind: 'image', data: '', path: '', alt: 'Better', before: 'old.png' }])

    session.fieldContext('', 'en').onUpload(picture('new.png'))
    session.setValue({ ...edit, after: image('new.png') })
    expect(session.getState().changes).toMatchObject([{ path: 'content/new.png', before: 'old.png' }])

    session.setValue({ ...edit, after: null })
    expect(session.getState().changes).toMatchObject([{ kind: 'field', after: null }])
  })

  it('carries exactly the files a list still uses, without counting them', async () => {
    const session = await openSession()
    const scope = session.itemScope('posts', 'first')
    const edit = { scope, locale: 'de', field: 'gallery', before: [], schema: { type: 'list', of: { type: 'image' } } } as const
    const context = session.fieldContext(scope, 'de')
    context.onUpload(picture('a.png'))
    context.onUpload(picture('b.png'))

    session.setValue({ ...edit, after: [image('a.png'), image('b.png')] })
    expect(session.getState().count).toBe(1)
    expect(session.changeset.list()).toHaveLength(3)
    expect(session.changeset.list()[1]).toMatchObject({ uploadOnly: true, path: 'content/de/_collections/posts/first/a.png' })

    session.setValue({ ...edit, after: [image('b.png')] })
    expect(session.changeset.list()).toHaveLength(2)

    session.revert(session.getState().changes[0]!)
    expect(session.changeset.isEmpty).toBe(true)
  })
})

describe('items', () => {
  it('lists new, hidden and deleted ones the way the site will have them', async () => {
    const session = await openSession()
    session.fieldContext(session.newItemScope('posts'), 'en').onUpload(picture('c.png'))
    session.createItem({ collection: 'posts', locale: 'en', slug: 'third', values: { title: 'The third', cover: image('c.png') } })
    session.setHidden('posts', 'en', 'first', true)
    const restore = session.deleteItem('posts', 'en', 'second')

    expect(session.items('posts', 'en').map(({ slug, status, state }) => [slug, status, state.created, state.deleted])).toEqual([
      ['third', 'live', true, false],
      ['first', 'hidden', false, false],
      ['second', 'live', false, true],
    ])
    expect(session.changeset.list()).toContainEqual(
      expect.objectContaining({ kind: 'image', path: 'content/_collections/posts/third/c.png' }),
    )

    restore()
    expect(session.itemState('posts', 'en', 'second').deleted).toBe(false)

    session.setHidden('posts', 'en', 'first', false)
    expect(session.getState().count).toBe(1)
  })

  it('edits and moves an item that is not published yet in place', async () => {
    const session = await openSession()
    session.createItem({ collection: 'posts', locale: 'en', slug: 'third', values: { title: 'The third' } })
    session.setValue({ scope: session.itemScope('posts', 'third'), locale: 'en', field: 'title', before: null, after: 'Better', schema: null })
    session.renameItem('posts', 'en', 'third', 'better')

    expect(session.getState().changes).toEqual([
      { kind: 'item-create', collection: 'posts', locale: 'en', slug: 'better', values: { title: 'Better' } },
    ])
  })

  it('drops an order that is the current one', async () => {
    const session = await openSession()
    session.reorder('posts', 'en', ['second', 'first'])
    expect(session.items('posts', 'en').map((item) => item.slug)).toEqual(['second', 'first'])

    session.reorder('posts', 'en', [])
    expect(session.getState().count).toBe(0)
  })

  it('puts what has no place in the order where the site will', async () => {
    const index = studioIndex()
    const slugsWith = async (orderBy: StudioCollection['orderBy']): Promise<string[]> => {
      const studio = async () => ({ ...index, collections: index.collections.map((entry) => ({ ...entry, orderBy })) })
      const session = await openSession({ api: fakeApi({ studio }) })
      session.createItem({ collection: 'posts', locale: 'en', slug: 'new', values: {} })
      session.reorder('posts', 'en', ['second'])
      return session.items('posts', 'en').map((item) => item.slug)
    }

    expect(await slugsWith({ field: 'date', direction: 'desc' })).toEqual(['new', 'first', 'second'])
    expect(await slugsWith(null)).toEqual(['new', 'second', 'first'])
  })
})

describe('publishing', () => {
  it('builds the next edit on what was published', async () => {
    const studio = vi.fn().mockResolvedValueOnce(studioIndex()).mockReturnValue(new Promise(() => {}))
    const session = await openSession({ api: fakeApi({ studio }) })
    setTitle(session, 'Hi')
    expect(await session.publish()).toEqual({ ok: true, live: 'now' })

    // Even before fresh content has arrived.
    expect(session.getState().count).toBe(0)
    expect(session.fieldInfo('', 'en', 'hero.title')?.value).toBe('Hi')
    expect(studio).toHaveBeenCalledTimes(2)
  })

  it('keeps an edit made while publishing, on top of the published one', async () => {
    let finish = (): void => {}
    const api = fakeApi({ publish: () => new Promise((resolve) => (finish = () => resolve({ ok: true }))) })
    const session = await openSession({ api })
    setTitle(session, 'Hi')
    const publishing = session.publish()
    setTitle(session, 'Hi there')
    finish()
    await publishing

    expect(session.getState().changes).toMatchObject([{ before: 'Hi', after: 'Hi there' }])
  })

  it('settles a conflict either way, and loses nothing in between', async () => {
    const conflict = { scope: '', locale: 'en', field: 'hero.title', theirs: 'Theirs' }
    const publish = vi.fn().mockRejectedValueOnce(staleBase([conflict])).mockResolvedValue({ ok: true })
    const session = await openSession({ api: fakeApi({ publish }) })
    setTitle(session, 'Mine')

    expect(await session.publish()).toMatchObject({ ok: false, conflicts: [conflict] })
    expect(session.getState()).toMatchObject({ count: 1, conflicts: [conflict], publishing: false })

    session.resolveConflict(conflict, 'mine')
    expect(session.getState()).toMatchObject({ conflicts: [], changes: [{ before: 'Theirs', after: 'Mine' }] })
    session.resolveConflict(conflict, 'theirs')
    expect(session.getState().count).toBe(0)
  })

  it('keeps everything when signed out or offline', async () => {
    const publish = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const session = await openSession({ api: fakeApi({ publish }) })
    setTitle(session, 'Hi')
    expect(await session.publish()).toMatchObject({ ok: false, problem: { action: 'retry' } })

    publish.mockRejectedValue(Object.assign(new Error(), { status: 401 }))
    expect(await session.publish()).toMatchObject({ ok: false, problem: { action: 'sign-in' } })
    expect(session.getState()).toMatchObject({ count: 1, signedOut: true })
  })
})
