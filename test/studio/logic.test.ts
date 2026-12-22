import { describe, expect, it } from 'vitest'
import type { Change, StudioCollection, StudioIndex, StudioItem } from '../../src/editor/types.js'
import { createOverlay, type CollectionView } from '../../src/studio/model.js'
import { formatLocation, parseLocation, type Location } from '../../src/studio/route.js'
import { buildSearchEntries, highlight, search } from '../../src/studio/search.js'
import { canArrange, columnsFor, duplicateValues, nextSort, PLAIN_QUERY, queryRows } from '../../src/studio/table.js'
import { studioIndex } from '../helpers/session.js'

const overlay = (index: StudioIndex, changes: readonly Change[] = []) =>
  createOverlay({ defaultLocale: 'en' })(index, changes)

const edit = (scope: string, field: string, after: string): Change =>
  ({ kind: 'field', scope, locale: 'en', field, before: null, after }) as Change

describe('addresses', () => {
  const places: Array<[string, Location]> = [
    ['#/', { route: { view: 'overview', query: '' }, locale: null }],
    ['#/?q=quiet+launch', { route: { view: 'overview', query: 'quiet launch' }, locale: null }],
    ['#/page', { route: { view: 'page', scope: '', field: null }, locale: null }],
    ['#/page/services/web?field=hero.title', { route: { view: 'page', scope: 'services/web', field: 'hero.title' }, locale: null }],
    ['#/collection/posts?language=de', { route: { view: 'collection', collection: 'posts' }, locale: 'de' }],
    ['#/collection/posts/new', { route: { view: 'item', collection: 'posts', slug: null, field: null }, locale: null }],
    ['#/collection/posts/item/new', { route: { view: 'item', collection: 'posts', slug: 'new', field: null }, locale: null }],
  ]

  it.each(places)('%s reads back as it was written', (hash, place) => {
    expect(parseLocation(hash)).toEqual(place)
    expect(formatLocation(place)).toBe(hash)
  })

  it('opens the overview for anything it does not know, broken escapes included', () => {
    for (const hash of ['', '#', '#nonsense', '#/collection']) {
      expect(parseLocation(hash).route).toEqual({ view: 'overview', query: '' })
    }
    expect(() => parseLocation('#/page/%E0%A4%A')).not.toThrow()
  })
})

describe('pending changes over the published site', () => {
  it('shows the new value, keeps the published one, and leaves the rest untouched', () => {
    const index = studioIndex()
    const lay = createOverlay({ defaultLocale: 'en' })
    const before = lay(index, [])
    const after = lay(index, [edit('', 'hero.title', 'Hello there')])

    const [title, ...others] = after.pages[0]!.fields
    expect(title).toMatchObject({ value: 'Hello there', published: 'Hello world', changed: true })
    // The same objects, or typing would draw every other field again.
    expect(others.every((field, position) => field === before.pages[0]!.fields[position + 1])).toBe(true)
    expect(after.collections[0]).toBe(before.collections[0])
  })

  it('marks edited, hidden and deleted entries and puts a new one among them', () => {
    const [posts] = overlay(studioIndex(), [
      edit('_collections/posts/first', 'title', 'Renamed'),
      { kind: 'item-draft', collection: 'posts', locale: 'en', slug: 'first', draft: true } as Change,
      { kind: 'item-delete', collection: 'posts', locale: 'en', slug: 'second' } as Change,
      { kind: 'item-create', collection: 'posts', locale: 'en', slug: 'third', values: { title: 'Third' } } as Change,
    ]).collections
    const row = (slug: string) => posts!.items.find((item) => item.slug === slug)

    expect(row('first')).toMatchObject({ title: 'Renamed', status: 'hidden', statusChanged: true, changedFields: ['title'] })
    expect(row('second')).toMatchObject({ deleted: true })
    expect(row('third')).toMatchObject({ title: 'Third', published: null })
  })

  it('ignores changes in another language', () => {
    const change = { ...edit('', 'hero.title', 'Hallo'), locale: 'de' } as Change
    expect(overlay(studioIndex(), [change]).pages[0]!.changes).toBe(0)
  })
})

const item = (slug: string, values: StudioItem['values'], patch: Partial<StudioItem> = {}): StudioItem => ({
  slug, title: String(values.title ?? slug), status: 'live', href: null, order: null, values,
  inherited: [], locked: [], translated: true, ...patch,
})

function collection(items: StudioItem[], patch: Partial<StudioCollection> = {}): CollectionView {
  const index = studioIndex()
  const base: StudioCollection = {
    ...index.collections[0]!,
    orderBy: null,
    fields: {
      title: { type: 'text' },
      date: { type: 'date' },
      kind: { type: 'select', options: [{ value: 'a', label: 'Zebra' }, { value: 'b', label: 'Apple' }] },
      ref: { type: 'text', editable: false },
    },
    items,
    ...patch,
  }
  return overlay({ ...index, collections: [base] }).collections[0]!
}

describe('the table', () => {
  const list = collection([
    item('one', { title: 'Café opening', date: '2026-04-02', kind: 'a' }),
    item('two', { title: 'Second', kind: 'b' }, { status: 'hidden' }),
    item('three', { title: 'Third', date: '2025-01-09', kind: 'a' }),
  ])
  const slugs = (query: Partial<typeof PLAIN_QUERY>) =>
    queryRows(list, { ...PLAIN_QUERY, ...query }).map((row) => row.slug)

  it('finds text without accents, by several words, and by what a cell shows', () => {
    expect(slugs({ search: 'cafe' })).toEqual(['one'])
    expect(slugs({ search: 'zebra third' })).toEqual(['three'])
    expect(slugs({ search: 'apr 2026' })).toEqual(['one'])
  })

  it('filters by status', () => {
    expect(slugs({ status: 'hidden' })).toEqual(['two'])
    expect(slugs({ status: 'changed' })).toEqual([])
  })

  it('sorts by the label of an option, with gaps last both ways', () => {
    expect(slugs({ sort: { by: 'kind', direction: 'asc' } })[0]).toBe('two')
    expect(slugs({ sort: { by: 'date', direction: 'asc' } })).toEqual(['three', 'one', 'two'])
    expect(slugs({ sort: { by: 'date', direction: 'desc' } })).toEqual(['one', 'three', 'two'])
  })

  it('goes back to the order of the site on the third click', () => {
    const first = nextSort(null, 'date', { type: 'date' })
    const second = nextSort(first, 'date', { type: 'date' })
    expect([first?.direction, second?.direction, nextSort(second, 'date', { type: 'date' })]).toEqual(['desc', 'asc', null])
  })

  it('lets entries be moved only while the whole hand-made order is in view', () => {
    const manual = { manualOrder: true }
    expect(canArrange(manual, PLAIN_QUERY)).toBe(true)
    expect(canArrange({ manualOrder: false }, PLAIN_QUERY)).toBe(false)
    expect(canArrange(manual, { ...PLAIN_QUERY, search: 'x' })).toBe(false)
    expect(canArrange(manual, { ...PLAIN_QUERY, status: 'live' })).toBe(false)
    expect(canArrange(manual, { ...PLAIN_QUERY, sort: { by: 'date', direction: 'asc' } })).toBe(false)
  })

  it('does not repeat the title as a column', () => {
    expect(columnsFor(list).details.map((column) => column.field)).not.toContain('title')
  })

  it('leaves locked fields out of a copy and says which', () => {
    const source = collection([item('one', { title: 'One', ref: 'X-1', kind: 'a' })])
    const { values, skipped } = duplicateValues(source, source.items[0]!)
    expect(values).toEqual({ title: 'One (copy)', kind: 'a' })
    expect(skipped).toEqual(['Ref'])
  })
})

describe('search across the site', () => {
  const entries = buildSearchEntries(overlay(studioIndex(), [edit('', 'hero.title', 'Freshly written')]))

  it('leads to the field, reads formatted text as plain, and knows pending changes', () => {
    const [bold] = search(entries, 'some bold').groups
    expect(bold?.hits[0]?.route).toEqual({ view: 'page', scope: '', field: 'intro' })
    expect(search(entries, 'freshly').total).toBe(1)
    expect(search(entries, 'hello world').total).toBe(0)
  })

  it('finds an entry by its title', () => {
    expect(search(entries, 'the second').groups[0]?.route).toMatchObject({ view: 'item', slug: 'second' })
  })

  it('marks matches in the original spelling', () => {
    expect(highlight('Ein Café am Hafen', 'cafe hafen').filter((part) => part.match).map((part) => part.text)).toEqual([
      'Café',
      'Hafen',
    ])
  })
})
