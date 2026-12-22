import type { ResolvedCollection } from '../config/resolve.js'
import type { ContentData } from '../core/path-expr.js'
import { getAtPath, parseFieldPath } from '../core/path-expr.js'

export interface CollectionItem<Data = ContentData> {
  readonly collection: string
  readonly slug: string
  readonly locale: string
  /** Repo-relative path of the item's YAML file. */
  readonly path: string
  readonly data: Data
  readonly draft: boolean
  /** Manual position written by the editor's reorder control. */
  readonly order: number | null
}

export type SortDirection = 'asc' | 'desc'

export interface ListOptions<Data = ContentData> {
  readonly limit?: number
  readonly orderBy?: string
  readonly direction?: SortDirection
  readonly filter?: (item: CollectionItem<Data>) => boolean
  /** Drafts are hidden by default and shown in the editor. */
  readonly includeDrafts?: boolean
}

/** Orders `undefined` last regardless of direction so gaps never lead a list. */
export function compareValues(a: unknown, b: unknown): number {
  const aMissing = a === undefined || a === null
  const bMissing = b === undefined || b === null
  if (aMissing && bMissing) return 0
  if (aMissing) return 1
  if (bMissing) return -1

  if (a instanceof Date || b instanceof Date) {
    const at = a instanceof Date ? a.getTime() : Date.parse(String(a))
    const bt = b instanceof Date ? b.getTime() : Date.parse(String(b))
    if (!Number.isNaN(at) && !Number.isNaN(bt)) return at - bt
  }

  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b)

  return String(a).localeCompare(String(b))
}

function valueFor(item: CollectionItem, field: string): unknown {
  return getAtPath(item.data, parseFieldPath(field))
}

/** Nothing to sort by — a date the client left blank included. */
function isUnsortable(value: unknown): boolean {
  return value === undefined || value === null || value === ''
}

const bySlug = (a: CollectionItem, b: CollectionItem): number => a.slug.localeCompare(b.slug)

/** Direction flips the values, never the gaps: an item without one stays last. */
function byValue(
  read: (item: CollectionItem) => unknown,
  direction: SortDirection,
): (a: CollectionItem, b: CollectionItem) => number {
  const sign = direction === 'desc' ? -1 : 1

  return (a, b) => {
    const left = read(a)
    const right = read(b)
    const gaps = Number(isUnsortable(left)) - Number(isUnsortable(right))

    if (gaps !== 0) return gaps
    if (isUnsortable(left)) return bySlug(a, b)
    return sign * compareValues(left, right) || bySlug(a, b)
  }
}

/**
 * Resolution order for a list's sort: an explicit `orderBy` prop, then the
 * order the client arranged by hand (`_order`), then the collection schema,
 * then slug.
 *
 * An item created after the client arranged the list has no position yet. With
 * a schema order those lead, sorted by it, because a new post belongs on top;
 * without one there is nothing to say they are newer, so they follow.
 */
export function sortItems<Item extends CollectionItem>(
  items: readonly Item[],
  collection: ResolvedCollection | null,
  options: Pick<ListOptions, 'orderBy' | 'direction'> = {},
): Item[] {
  if (options.orderBy) {
    const field = options.orderBy
    return [...items].sort(byValue((item) => valueFor(item, field), options.direction ?? 'asc'))
  }

  const schema = collection?.orderBy ?? null
  const bySchema = schema
    ? byValue((item) => valueFor(item, schema.field), options.direction ?? schema.direction)
    : (a: CollectionItem, b: CollectionItem) => (options.direction === 'desc' ? -bySlug(a, b) : bySlug(a, b))

  const placed = items.filter((item) => item.order !== null)
  if (placed.length === 0) return [...items].sort(bySchema)

  placed.sort(byValue((item) => item.order, options.direction ?? 'asc'))
  const unplaced = items.filter((item) => item.order === null).sort(bySchema)

  return schema ? [...unplaced, ...placed] : [...placed, ...unplaced]
}

export function applyListOptions<Item extends CollectionItem>(
  items: readonly Item[],
  collection: ResolvedCollection | null,
  options: ListOptions = {},
): Item[] {
  let result = options.includeDrafts ? [...items] : items.filter((item) => !item.draft)

  if (options.filter) result = result.filter(options.filter)

  result = sortItems(result, collection, options)

  if (typeof options.limit === 'number' && options.limit >= 0) {
    result = result.slice(0, options.limit)
  }

  return result
}
