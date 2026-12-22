import type { FieldSchema, OrderBy } from '../config/index.js'
import { compareValues } from '../content/collections.js'
import { labelFor } from '../core/fields.js'
import { isPending, type CollectionView, type Row } from './model.js'
import { fold, termsOf } from './search.js'
import { cellText, searchText } from './text.js'

export interface Column {
  readonly field: string
  readonly label: string
  readonly schema: FieldSchema
}

export interface Columns {
  /** Field shown as a thumbnail beside the title. */
  readonly image: string | null
  readonly details: readonly Column[]
}

const MAX_DETAILS = 3

/** How much a glance at a column tells apart one item from the next. */
const WORTH: Partial<Record<FieldSchema['type'], number>> = {
  date: 5,
  select: 4,
  number: 3,
  text: 2,
  boolean: 1,
}

/**
 * The columns a client would have picked: what the site sorts by, then short
 * facts. Long text says nothing in one line of a table.
 */
export function columnsFor(collection: Pick<CollectionView, 'fields' | 'slugFrom' | 'orderBy'>): Columns {
  const fields = Object.entries(collection.fields)
  const image = fields.find(([, schema]) => schema.type === 'image')?.[0] ?? null

  const scored = fields.flatMap(([field, schema], position) => {
    if (field === collection.slugFrom) return []
    if (schema.type === 'text' && schema.multiline) return []
    const worth = collection.orderBy?.field === field ? 10 : WORTH[schema.type]
    if (worth === undefined) return []
    // A field no client can touch is there for the developer.
    return [{ field, schema, position, worth: schema.editable === false ? worth - 4 : worth }]
  })

  const chosen = scored
    .sort((a, b) => b.worth - a.worth || a.position - b.position)
    .slice(0, MAX_DETAILS)
    .filter((entry) => entry.worth > 0)
    .sort((a, b) => a.position - b.position)

  return { image, details: chosen.map(({ field, schema }) => ({ field, schema, label: labelFor(field, schema) })) }
}

export type StatusFilter = 'all' | 'live' | 'hidden' | 'changed' | 'untranslated'

export interface Sort {
  /** A field, or `''` for the title and `_status` for the status. */
  readonly by: string
  readonly direction: 'asc' | 'desc'
}

export interface TableQuery {
  readonly search: string
  readonly status: StatusFilter
  /** Null shows the site's own order. */
  readonly sort: Sort | null
}

export const PLAIN_QUERY: TableQuery = { search: '', status: 'all', sort: null }

/** Rows can only be put in order by hand while they are shown in that order, all of them. */
export function canArrange(collection: Pick<CollectionView, 'manualOrder'>, query: TableQuery): boolean {
  return collection.manualOrder && query.search.trim() === '' && query.status === 'all' && query.sort === null
}

export function countByStatus(rows: readonly Row[]): Readonly<Record<StatusFilter, number>> {
  const counts = { all: rows.length, live: 0, hidden: 0, changed: 0, untranslated: 0 }
  for (const row of rows) {
    counts[row.status] += 1
    if (isPending(row)) counts.changed += 1
    if (!row.translated) counts.untranslated += 1
  }
  return counts
}

function hasStatus(row: Row, status: StatusFilter): boolean {
  if (status === 'all') return true
  if (status === 'changed') return isPending(row)
  if (status === 'untranslated') return !row.translated
  return row.status === status
}

const haystacks = new WeakMap<Row, string>()

function haystackOf(row: Row, fields: Readonly<Record<string, FieldSchema>>): string {
  let text = haystacks.get(row)
  if (text === undefined) {
    text = fold(
      [
        row.title,
        row.slug,
        ...Object.entries(fields).flatMap(([field, schema]) => [
          searchText(row.values[field] ?? null, schema),
          // As the table writes it, so "Apr 2026" finds what it shows.
          schema.type === 'date' ? cellText(row.values[field], schema) : '',
        ]),
      ].join('\n'),
    )
    haystacks.set(row, text)
  }
  return text
}

function sortKey(row: Row, by: string, schema: FieldSchema | undefined): unknown {
  if (by === '') return row.title.toLowerCase()
  if (by === '_status') return row.status
  const value = row.values[by]
  if (value === undefined || value === null || value === '') return null
  return schema?.type === 'select' || schema?.type === 'text' ? cellText(value, schema).toLowerCase() : value
}

export function queryRows(
  collection: Pick<CollectionView, 'items' | 'fields'>,
  query: TableQuery,
): readonly Row[] {
  const terms = termsOf(query.search)
  let rows = collection.items

  if (query.status !== 'all') rows = rows.filter((row) => hasStatus(row, query.status))
  if (terms.length > 0) {
    rows = rows.filter((row) => {
      const text = haystackOf(row, collection.fields)
      return terms.every((term) => text.includes(term))
    })
  }

  const { sort } = query
  if (!sort) return rows

  const sign = sort.direction === 'desc' ? -1 : 1
  const schema = collection.fields[sort.by]
  const keyed = rows.map((row, position) => ({ row, position, key: sortKey(row, sort.by, schema) }))
  keyed.sort((a, b) => {
    // Gaps stay last in both directions: nobody sorts to find what is missing.
    if (a.key === null || b.key === null) return Number(a.key === null) - Number(b.key === null) || a.position - b.position
    return sign * compareValues(a.key, b.key) || a.position - b.position
  })
  return keyed.map((entry) => entry.row)
}

/** First click sorts the way people usually want it; the third gives the site's order back. */
export function nextSort(current: Sort | null, by: string, schema?: FieldSchema): Sort | null {
  const first = schema?.type === 'date' || schema?.type === 'number' || schema?.type === 'boolean' ? 'desc' : 'asc'
  if (current?.by !== by) return { by, direction: first }
  if (current.direction === first) return { by, direction: first === 'asc' ? 'desc' : 'asc' }
  return null
}

/** The automatic order in words, e.g. "Date, newest first". */
export function describeOrder(orderBy: OrderBy | null, fields: Readonly<Record<string, FieldSchema>>): string {
  if (!orderBy) return 'By web address, A to Z'
  const schema = fields[orderBy.field]
  const label = labelFor(orderBy.field, schema)
  const [up, down] = {
    date: ['oldest first', 'newest first'],
    number: ['lowest first', 'highest first'],
    boolean: ['no first', 'yes first'],
  }[schema?.type as 'date' | 'number' | 'boolean'] ?? ['A to Z', 'Z to A']
  return `${label}, ${orderBy.direction === 'desc' ? down : up}`
}

/**
 * The values a copy starts from. Fields a client cannot edit are the
 * developer's to fill in, so they do not travel.
 */
export function duplicateValues(
  collection: Pick<CollectionView, 'fields' | 'slugFrom'>,
  row: Row,
): { readonly values: Row['values']; readonly skipped: readonly string[] } {
  const values: Record<string, Row['values'][string]> = {}
  const skipped: string[] = []

  for (const [field, schema] of Object.entries(collection.fields)) {
    const value = row.values[field]
    if (value === undefined || value === null) continue
    const locked =
      schema.editable === false ||
      row.locked.some((path) => path === field || path.startsWith(`${field}.`))
    if (locked && field !== collection.slugFrom) skipped.push(labelFor(field, schema))
    else values[field] = value
  }

  values[collection.slugFrom] = `${row.title} (copy)`
  return { values, skipped }
}
