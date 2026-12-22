import { describe, expect, it, vi } from 'vitest'
import { Changeset } from '../../src/editor/changeset.js'

const field = (over: Partial<Parameters<Changeset['setField']>[0]> = {}) => ({
  scope: 'about',
  locale: 'en',
  field: 'heroTitle',
  before: 'About us',
  after: 'About the team',
  ...over,
})

describe('Changeset field edits', () => {
  it('records an edit', () => {
    const changeset = new Changeset()
    changeset.setField(field())

    expect(changeset.size).toBe(1)
    expect(changeset.getField('about', 'en', 'heroTitle')).toMatchObject({
      before: 'About us',
      after: 'About the team',
    })
  })

  it('replaces rather than appends when the same field is edited twice', () => {
    const changeset = new Changeset()
    changeset.setField(field({ after: 'One' }))
    changeset.setField(field({ after: 'Two' }))

    expect(changeset.size).toBe(1)
    expect(changeset.getField('about', 'en', 'heroTitle')?.after).toBe('Two')
  })

  it('drops the change when the value returns to its original', () => {
    const changeset = new Changeset()
    changeset.setField(field({ after: 'Changed' }))
    expect(changeset.size).toBe(1)

    changeset.setField(field({ after: 'About us' }))
    expect(changeset.size).toBe(0)
    expect(changeset.isEmpty).toBe(true)
  })

  it('treats a null original as an empty string', () => {
    const changeset = new Changeset()
    changeset.setField(field({ before: null, after: '' }))
    expect(changeset.size).toBe(0)
  })

  it('keeps edits to the same field in different locales apart', () => {
    const changeset = new Changeset()
    changeset.setField(field({ locale: 'en' }))
    changeset.setField(field({ locale: 'de', after: 'Über uns' }))

    expect(changeset.size).toBe(2)
  })

  it('keeps edits to the same field name in different scopes apart', () => {
    const changeset = new Changeset()
    changeset.setField(field({ scope: 'about' }))
    changeset.setField(field({ scope: 'contact' }))

    expect(changeset.size).toBe(2)
  })
})

describe('Changeset images', () => {
  const image = {
    scope: 'about',
    locale: 'en',
    field: 'aboutImg',
    before: 'old.png',
    path: 'content/about/new.png',
    filename: 'new.png',
    width: 800,
    height: 600,
    alt: 'New',
    data: 'AAAA',
  }

  it('records an image change alongside a field change', () => {
    const changeset = new Changeset()
    changeset.setField(field())
    changeset.setImage(image)

    expect(changeset.size).toBe(2)
    expect(changeset.getImage('about', 'en', 'aboutImg')?.filename).toBe('new.png')
  })

  it('does not collide with a field of the same name', () => {
    const changeset = new Changeset()
    changeset.setField(field({ field: 'aboutImg', before: null, after: 'x' }))
    changeset.setImage(image)

    expect(changeset.size).toBe(2)
  })
})

describe('Changeset collection items', () => {
  it('records a creation', () => {
    const changeset = new Changeset()
    changeset.createItem({ collection: 'posts', locale: 'en', slug: 'new-post', values: { title: 'New' } })

    expect(changeset.list()).toEqual([
      { kind: 'item-create', collection: 'posts', locale: 'en', slug: 'new-post', values: { title: 'New' } },
    ])
  })

  it('undoes the creation when a newly created item is deleted', () => {
    const changeset = new Changeset()
    changeset.createItem({ collection: 'posts', locale: 'en', slug: 'new-post', values: {} })
    changeset.deleteItem('posts', 'en', 'new-post')

    expect(changeset.isEmpty).toBe(true)
  })

  it('records a deletion for an item that already exists', () => {
    const changeset = new Changeset()
    changeset.deleteItem('posts', 'en', 'hello-world')

    expect(changeset.list()).toEqual([
      { kind: 'item-delete', collection: 'posts', locale: 'en', slug: 'hello-world' },
    ])
  })

  it('records a draft toggle', () => {
    const changeset = new Changeset()
    changeset.setItemDraft('posts', 'en', 'hello-world', true)

    expect(changeset.getItemDraft('posts', 'en', 'hello-world')).toBe(true)
    expect(changeset.list()).toEqual([
      { kind: 'item-draft', collection: 'posts', locale: 'en', slug: 'hello-world', draft: true },
    ])
  })

  it('folds a draft toggle into a pending creation rather than adding a change', () => {
    const changeset = new Changeset()
    changeset.createItem({ collection: 'posts', locale: 'en', slug: 'new', values: { title: 'N' } })
    changeset.setItemDraft('posts', 'en', 'new', true)

    expect(changeset.size).toBe(1)
    expect(changeset.list()[0]).toMatchObject({
      kind: 'item-create',
      values: { title: 'N', _draft: true },
    })
  })

  it('clears a draft toggle when the pending creation is undone', () => {
    const changeset = new Changeset()
    changeset.createItem({ collection: 'posts', locale: 'en', slug: 'new', values: {} })
    changeset.setItemDraft('posts', 'en', 'new', true)
    changeset.deleteItem('posts', 'en', 'new')

    expect(changeset.isEmpty).toBe(true)
  })

  it('keeps only the latest reorder', () => {
    const changeset = new Changeset()
    changeset.reorderItems('posts', 'en', ['a', 'b'])
    changeset.reorderItems('posts', 'en', ['b', 'a'])

    expect(changeset.size).toBe(1)
    expect(changeset.list()[0]).toMatchObject({ order: ['b', 'a'] })
  })
})

describe('Changeset observation', () => {
  it('notifies subscribers on every mutation', () => {
    const changeset = new Changeset()
    const listener = vi.fn()
    const unsubscribe = changeset.subscribe(listener)

    changeset.setField(field())
    expect(listener).toHaveBeenCalledTimes(1)

    changeset.clear()
    expect(listener).toHaveBeenCalledTimes(2)

    unsubscribe()
    changeset.setField(field())
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('lists the changes for one scope', () => {
    const changeset = new Changeset()
    changeset.setField(field({ scope: 'about' }))
    changeset.setField(field({ scope: 'contact' }))
    changeset.createItem({ collection: 'posts', locale: 'en', slug: 'x', values: {} })

    expect(changeset.forScope('about', 'en')).toHaveLength(1)
  })

  it('builds a publish request carrying the base commit', () => {
    const changeset = new Changeset()
    changeset.setField(field())

    expect(changeset.toRequest('abc123')).toMatchObject({
      baseSha: 'abc123',
      changes: [{ kind: 'field' }],
    })
  })
})

describe('Changeset values and items', () => {
  it('compares structured values by content', () => {
    const changeset = new Changeset()
    changeset.setField({ ...field(), before: ['a', 'b'], after: ['a', 'b', 'c'] })
    expect(changeset.size).toBe(1)

    changeset.setField({ ...field(), before: ['a', 'b'], after: ['a', 'b'] })
    expect(changeset.isEmpty).toBe(true)
  })

  it('drops a rename back to the original address', () => {
    const changeset = new Changeset()
    changeset.renameItem('posts', 'en', 'old', 'new')
    expect(changeset.list()).toEqual([
      { kind: 'item-rename', collection: 'posts', locale: 'en', slug: 'old', nextSlug: 'new' },
    ])

    changeset.renameItem('posts', 'en', 'old', 'old')
    expect(changeset.isEmpty).toBe(true)
  })

  it('keeps uploads for a list apart by file, not by position', () => {
    const changeset = new Changeset()
    const upload = {
      scope: 'about',
      locale: 'en',
      field: 'gallery.0',
      before: null,
      filename: 'a.png',
      width: 1,
      height: 1,
      alt: '',
      data: 'x',
      uploadOnly: true,
    }
    changeset.setImage({ ...upload, path: 'content/about/a.png' })
    changeset.setImage({ ...upload, path: 'content/about/b.png' })
    expect(changeset.size).toBe(2)
  })
})
