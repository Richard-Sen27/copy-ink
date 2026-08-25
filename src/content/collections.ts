import type { ResolvedCollection } from '../config/resolve.js'
import type { ContentData } from '../core/path-expr.js'
import { getAtPath, parseFieldPath } from '../core/path-expr.js'

export interface CollectionItem {
  readonly collection: string
  readonly slug: string
  readonly locale: string
  /** Repo-relative path of the item's YAML file. */
  readonly path: string
  readonly data: ContentData
  readonly draft: boolean
  /** Manual position written by the editor's reorder control. */
  readonly order: number | null
}

export type SortDirection = 'asc' | 'desc'

export interface ListOptions {
  readonly limit?: number
  readonly orderBy?: string
  readonly direction?: SortDirection
  readonly filter?: (item: CollectionItem) => boolean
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

/** True when at least one item carries an explicit `_order`. */
function hasManualOrder(items: readonly CollectionItem[]): boolean {
  return items.some((item) => item.order !== null)
}

/**
 * Resolution order for a list's sort: an explicit `orderBy` prop, then the
 * collection schema, then manual `_order`, then slug.
 */
export function sortItems(
  items: readonly CollectionItem[],
  collection: ResolvedCollection | null,
  options: Pick<ListOptions, 'orderBy' | 'direction'> = {},
): CollectionItem[] {
  const field = options.orderBy ?? collection?.orderBy?.field ?? null
  const direction: SortDirection =
    options.direction ?? (options.orderBy ? 'asc' : collection?.orderBy?.direction) ?? 'asc'

  const sorted = [...items]

  if (field) {
    sorted.sort((a, b) => {
      const primary = compareValues(valueFor(a, field), valueFor(b, field))
      return primary !== 0 ? primary : a.slug.localeCompare(b.slug)
    })
  } else if (hasManualOrder(sorted)) {
    sorted.sort((a, b) => {
      const primary = compareValues(a.order, b.order)
      return primary !== 0 ? primary : a.slug.localeCompare(b.slug)
    })
  } else {
    sorted.sort((a, b) => a.slug.localeCompare(b.slug))
  }

  return direction === 'desc' ? sorted.reverse() : sorted
}

export function applyListOptions(
  items: readonly CollectionItem[],
  collection: ResolvedCollection | null,
  options: ListOptions = {},
): CollectionItem[] {
  let result = options.includeDrafts ? [...items] : items.filter((item) => !item.draft)

  if (options.filter) result = result.filter(options.filter)

  result = sortItems(result, collection, options)

  if (typeof options.limit === 'number' && options.limit >= 0) {
    result = result.slice(0, options.limit)
  }

  return result
}
