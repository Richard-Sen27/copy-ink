import { sortItems, type CollectionItem } from '../content/collections.js'
import { labelFor, valuesEqual, type FieldValue } from '../core/fields.js'
import { itemHref } from '../core/links.js'
import type { Change, StudioCollection, StudioField, StudioIndex, StudioItem, StudioPage } from '../editor/types.js'

/**
 * What the studio shows: the published site with the client's pending changes
 * laid over it. Everything on screen reads from this one place, so a table, the
 * search and a form can never disagree about what a field says.
 */
export interface StudioView {
  readonly pages: readonly PageView[]
  readonly collections: readonly CollectionView[]
}

export interface PageField extends StudioField {
  /** `value` includes pending changes; this is what the site has now. */
  readonly published: FieldValue
  readonly changed: boolean
}

export interface PageView extends Omit<StudioPage, 'fields'> {
  readonly fields: readonly PageField[]
  readonly changes: number
}

export interface Row extends StudioItem {
  /** Null for an item that is not on the site yet. */
  readonly published: StudioItem | null
  readonly deleted: boolean
  /** Fields with a pending change. */
  readonly changedFields: readonly string[]
  readonly statusChanged: boolean
  /** The address it will have once published, when that is about to change. */
  readonly nextSlug: string | null
}

export interface CollectionView extends Omit<StudioCollection, 'items'> {
  /** In the order the site will show them. Deleted ones stay, marked. */
  readonly items: readonly Row[]
  readonly orderChanged: boolean
  readonly changes: number
}

export function isPending(row: Row): boolean {
  return (
    row.published === null ||
    row.deleted ||
    row.statusChanged ||
    row.nextSlug !== null ||
    row.changedFields.length > 0
  )
}

export function itemScope(collection: { readonly name: string; readonly path?: string }, slug: string): string {
  return `${collection.path ?? `_collections/${collection.name}`}/${slug}`
}

const EMPTY: readonly Change[] = []

/** A pending field or image change as the value the field will hold. */
function valueAfter(change: Change): { field: string; value: FieldValue } | null {
  if (change.kind === 'field') return { field: change.field, value: change.after }
  if (change.kind !== 'image' || change.uploadOnly) return null

  const { filename, alt, width, height, original } = change
  const kept = typeof original === 'object' && original !== null && !Array.isArray(original) ? original : {}
  return { field: change.field, value: { ...kept, _type: 'image', src: filename, alt, width, height } }
}

/** Alt text of an image can change on its own, as `cover.alt`. */
function write(values: Record<string, FieldValue>, path: string, value: FieldValue): void {
  const [key, ...rest] = path.split('.')
  if (rest.length === 0) {
    values[key!] = value
    return
  }

  const current = values[key!]
  const nested =
    typeof current === 'object' && current !== null && !Array.isArray(current)
      ? { ...(current as Record<string, FieldValue>) }
      : {}
  write(nested, rest.join('.'), value)
  values[key!] = nested
}

const untouched = new WeakMap<StudioField, PageField>()

function untouchedField(field: StudioField): PageField {
  const known = untouched.get(field)
  if (known) return known
  const view = { ...field, published: field.value, changed: false }
  untouched.set(field, view)
  return view
}

function pageView(page: StudioPage, changes: readonly Change[]): PageView {
  const after = new Map<string, FieldValue>()
  for (const change of changes) {
    const next = valueAfter(change)
    if (next) after.set(next.field, next.value)
  }

  let count = 0
  const fields = page.fields.map((field): PageField => {
    const own = after.has(field.field)
    const parts = [...after.keys()].filter((path) => path.startsWith(`${field.field}.`))
    if (!own && parts.length === 0) return untouchedField(field)

    const holder: Record<string, FieldValue> = { value: own ? after.get(field.field)! : field.value }
    for (const path of parts) write(holder, `value.${path.slice(field.field.length + 1)}`, after.get(path)!)

    count += 1
    return { ...field, published: field.value, value: holder.value!, changed: true, inherited: false }
  })

  return { ...page, fields, changes: count }
}

interface ItemChanges {
  readonly fields: readonly Change[]
  readonly deleted: boolean
  readonly draft: boolean | null
  readonly nextSlug: string | null
}

const UNCHANGED: ItemChanges = { fields: EMPTY, deleted: false, draft: null, nextSlug: null }

function titleOf(values: Readonly<Record<string, FieldValue>>, slugFrom: string, slug: string): string {
  const title = values[slugFrom]
  return typeof title === 'string' && title.trim() !== '' ? title : labelFor(slug)
}

function rowOf(item: StudioItem, slugFrom: string, pending: ItemChanges): Row {
  const values: Record<string, FieldValue> = { ...item.values }
  const changed = new Set<string>()

  for (const change of pending.fields) {
    const next = valueAfter(change)
    if (!next) continue
    write(values, next.field, next.value)
    changed.add(next.field.split('.')[0]!)
  }

  const status = pending.draft === null ? item.status : pending.draft ? 'hidden' : 'live'

  return {
    ...item,
    values,
    title: changed.size > 0 ? titleOf(values, slugFrom, item.slug) : item.title,
    status,
    published: item,
    deleted: pending.deleted,
    changedFields: [...changed],
    statusChanged: status !== item.status,
    nextSlug: pending.nextSlug,
  }
}

const sameList = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((entry, index) => entry === b[index])

export interface OverlayOptions {
  readonly defaultLocale: string
}

/**
 * Returns a function laying changes over an index. It remembers its last
 * result and hands back the same object for whatever did not change, so typing
 * in one field re-renders that field and not five hundred rows.
 */
export function createOverlay(options: OverlayOptions): (index: StudioIndex, changes: readonly Change[]) => StudioView {
  const pages = new WeakMap<StudioPage, { changes: readonly Change[]; view: PageView }>()
  const rows = new WeakMap<StudioItem, { pending: ItemChanges; row: Row }>()
  const created = new WeakMap<Change, { fields: readonly Change[]; draft: boolean | null; row: Row }>()
  const lists = new WeakMap<StudioCollection, CollectionView>()

  return (index, all) => {
    const changes = all.filter((change) => change.locale === index.locale)
    const byScope = new Map<string, Change[]>()
    for (const change of changes) {
      if (change.kind !== 'field' && change.kind !== 'image') continue
      const list = byScope.get(change.scope)
      if (list) list.push(change)
      else byScope.set(change.scope, [change])
    }

    return {
      pages: index.pages.map((page) => {
        const own = byScope.get(page.scope) ?? EMPTY
        const known = pages.get(page)
        if (known && sameList(known.changes, own)) return known.view
        const view = pageView(page, own)
        pages.set(page, { changes: own, view })
        return view
      }),

      collections: index.collections.map((collection) => {
        const own = changes.filter((change) => 'collection' in change && change.collection === collection.name)
        const deleted = new Set<string>()
        const drafts = new Map<string, boolean>()
        const renames = new Map<string, string>()
        let order: readonly string[] | null = null

        for (const change of own) {
          if (change.kind === 'item-delete') deleted.add(change.slug)
          else if (change.kind === 'item-draft') drafts.set(change.slug, change.draft)
          else if (change.kind === 'item-rename') renames.set(change.slug, change.nextSlug)
          else if (change.kind === 'item-reorder') order = change.order
        }

        const existing = collection.items.map((item): Row => {
          const nextSlug = renames.get(item.slug) ?? null
          const fields = [
            ...(byScope.get(itemScope(collection, item.slug)) ?? EMPTY),
            // Both addresses are valid for an item about to move.
            ...((nextSlug && byScope.get(itemScope(collection, nextSlug))) || EMPTY),
          ]
          const pending: ItemChanges = {
            fields,
            deleted: deleted.has(item.slug),
            draft: drafts.get(item.slug) ?? null,
            nextSlug,
          }
          const known = rows.get(item)
          if (
            known &&
            known.pending.deleted === pending.deleted &&
            known.pending.draft === pending.draft &&
            known.pending.nextSlug === pending.nextSlug &&
            sameList(known.pending.fields, fields)
          ) {
            return known.row
          }
          const row = rowOf(item, collection.slugFrom, pending)
          rows.set(item, { pending, row })
          return row
        })

        const fresh = own.flatMap((change): Row[] => {
          if (change.kind !== 'item-create') return []
          const fields = byScope.get(itemScope(collection, change.slug)) ?? EMPTY
          const draft = drafts.get(change.slug) ?? null
          const known = created.get(change)
          if (known && known.draft === draft && sameList(known.fields, fields)) return [known.row]

          const { _draft, ...values } = change.values
          const base: StudioItem = {
            slug: change.slug,
            title: titleOf(values, collection.slugFrom, change.slug),
            status: _draft === true ? 'hidden' : 'live',
            href: collection.route
              ? itemHref(collection.route, change.slug, index.locale, options.defaultLocale)
              : null,
            order: null,
            values,
            inherited: [],
            locked: [],
            translated: true,
          }
          const row = {
            ...rowOf(base, collection.slugFrom, { ...UNCHANGED, fields, draft }),
            published: null,
            statusChanged: false,
          }
          created.set(change, { fields, draft, row })
          return [row]
        })

        const merged = [...fresh, ...existing]
        const items = fresh.length === 0 && order === null ? existing : arrange(merged, collection, order)
        const orderChanged = order !== null
        const known = lists.get(collection)
        if (known && known.orderChanged === orderChanged && sameList(known.items, items)) return known

        const view: CollectionView = {
          ...collection,
          items,
          orderChanged,
          manualOrder: order === null ? collection.manualOrder : order.length > 0,
          changes: items.filter(isPending).length + (orderChanged ? 1 : 0),
        }
        lists.set(collection, view)
        return view
      }),
    }
  }
}

/** Puts rows in the order the site will show them, by the site's own rules. */
function arrange(rows: readonly Row[], collection: StudioCollection, order: readonly string[] | null): readonly Row[] {
  const place = order && new Map(order.map((slug, index) => [slug, index]))

  const items = rows.map((row) => ({
    row,
    collection: collection.name,
    slug: row.slug,
    locale: '',
    path: '',
    data: row.values as CollectionItem['data'],
    draft: row.status === 'hidden',
    order: place
      ? (place.get(row.slug) ?? (row.nextSlug === null ? undefined : place.get(row.nextSlug)) ?? null)
      : row.order,
  }))

  // Only the sort order is read, not the rest of a resolved collection.
  const schema = { orderBy: collection.orderBy } as Parameters<typeof sortItems>[1]
  return sortItems(items, schema).map((item) => item.row)
}

/** Whether a field has nothing in it that a visitor would see. */
export function isEmptyValue(value: FieldValue): boolean {
  return valuesEqual(value, null) || (Array.isArray(value) && value.length === 0)
}
