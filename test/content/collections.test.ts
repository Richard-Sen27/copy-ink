import { describe, expect, it } from 'vitest'
import type { ResolvedCollection } from '../../src/config/resolve.js'
import {
  applyListOptions,
  compareValues,
  sortItems,
  type CollectionItem,
} from '../../src/content/collections.js'

const collection: ResolvedCollection = {
  name: 'posts',
  label: 'Blog posts',
  path: '_collections/posts',
  slugFrom: 'title',
  route: null,
  orderBy: { field: 'date', direction: 'desc' },
  fields: {
    title: { type: 'text', required: true },
    date: { type: 'date', required: true },
  },
}

const item = (slug: string, data: Record<string, unknown> = {}): CollectionItem => ({
  collection: 'posts',
  slug,
  locale: 'en',
  path: `content/_collections/posts/${slug}.yml`,
  data,
  draft: data._draft === true,
  order: typeof data._order === 'number' ? data._order : null,
})

describe('compareValues', () => {
  it('sorts numbers, booleans and strings', () => {
    expect(compareValues(1, 2)).toBeLessThan(0)
    expect(compareValues(false, true)).toBeLessThan(0)
    expect(compareValues('a', 'b')).toBeLessThan(0)
  })

  it('sorts ISO dates chronologically', () => {
    expect(compareValues('2026-01-01', '2026-02-01')).toBeLessThan(0)
    expect(compareValues(new Date('2026-01-01'), new Date('2025-01-01'))).toBeGreaterThan(0)
  })

  it('sorts missing values last in either direction', () => {
    expect(compareValues(undefined, 1)).toBeGreaterThan(0)
    expect(compareValues(null, 'a')).toBeGreaterThan(0)
    expect(compareValues(undefined, null)).toBe(0)
  })
})

describe('sortItems', () => {
  const items = [
    item('b', { date: '2026-02-01' }),
    item('a', { date: '2026-03-01' }),
    item('c', { date: '2026-01-01' }),
  ]

  it('uses the collection schema orderBy by default', () => {
    expect(sortItems(items, collection).map((i) => i.slug)).toEqual(['a', 'b', 'c'])
  })

  it('lets an explicit orderBy prop win, defaulting to ascending', () => {
    expect(sortItems(items, collection, { orderBy: 'date' }).map((i) => i.slug)).toEqual([
      'c',
      'b',
      'a',
    ])
  })

  it('honours an explicit direction', () => {
    expect(
      sortItems(items, collection, { orderBy: 'date', direction: 'desc' }).map((i) => i.slug),
    ).toEqual(['a', 'b', 'c'])
  })

  it('falls back to manual _order when no orderBy is configured', () => {
    const manual = [item('x', { _order: 2 }), item('y', { _order: 1 }), item('z', { _order: 3 })]
    expect(sortItems(manual, null).map((i) => i.slug)).toEqual(['y', 'x', 'z'])
  })

  it('falls back to slug when nothing else applies', () => {
    const plain = [item('c'), item('a'), item('b')]
    expect(sortItems(plain, null).map((i) => i.slug)).toEqual(['a', 'b', 'c'])
  })

  it('breaks ties by slug', () => {
    const tied = [item('b', { date: '2026-01-01' }), item('a', { date: '2026-01-01' })]
    expect(sortItems(tied, null, { orderBy: 'date' }).map((i) => i.slug)).toEqual(['a', 'b'])
  })
})

describe('applyListOptions', () => {
  const items = [
    item('a', { date: '2026-03-01' }),
    item('b', { date: '2026-02-01' }),
    item('draft', { date: '2026-04-01', _draft: true }),
  ]

  it('hides drafts by default', () => {
    expect(applyListOptions(items, collection).map((i) => i.slug)).toEqual(['a', 'b'])
  })

  it('includes drafts for the editor', () => {
    expect(applyListOptions(items, collection, { includeDrafts: true }).map((i) => i.slug)).toEqual([
      'draft',
      'a',
      'b',
    ])
  })

  it('applies a limit after sorting', () => {
    expect(applyListOptions(items, collection, { limit: 1 }).map((i) => i.slug)).toEqual(['a'])
  })

  it('treats a zero limit as an empty list', () => {
    expect(applyListOptions(items, collection, { limit: 0 })).toEqual([])
  })

  it('applies a custom filter', () => {
    expect(
      applyListOptions(items, collection, { filter: (i) => i.slug !== 'a' }).map((i) => i.slug),
    ).toEqual(['b'])
  })
})
