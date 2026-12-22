import { valuesEqual, type FieldValue } from '../core/fields.js'
import type {
  Change,
  FieldChange,
  ImageChange,
  ItemCreateChange,
  PublishRequest,
} from './types.js'

const fieldKey = (scope: string, locale: string, field: string): string =>
  `field:${locale}:${scope}:${field}`
const imageKey = (scope: string, locale: string, field: string): string =>
  `image:${locale}:${scope}:${field}`
const createKey = (collection: string, locale: string, slug: string): string =>
  `item-create:${locale}:${collection}:${slug}`
const deleteKey = (collection: string, locale: string, slug: string): string =>
  `item-delete:${locale}:${collection}:${slug}`
const draftKey = (collection: string, locale: string, slug: string): string =>
  `item-draft:${locale}:${collection}:${slug}`
const renameKey = (collection: string, locale: string, slug: string): string =>
  `item-rename:${locale}:${collection}:${slug}`
const reorderKey = (collection: string, locale: string): string =>
  `item-reorder:${locale}:${collection}`

/**
 * Edits accumulate here for the whole session and leave as a single commit.
 *
 * Setting a field back to its original value drops the change entirely, so the
 * "3 changes" badge and the diff preview never claim an edit that is not one.
 */
export class Changeset {
  private readonly changes = new Map<string, Change>()
  private readonly listeners = new Set<() => void>()
  /**
   * `useSyncExternalStore` compares snapshots by reference, so `list()` must
   * return the same array until something actually changes — rebuilding it on
   * every read would re-render forever.
   */
  private snapshot: Change[] | null = null

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(): void {
    this.snapshot = null
    for (const listener of this.listeners) listener()
  }

  setField(input: {
    scope: string
    locale: string
    field: string
    before: FieldValue
    after: FieldValue
  }): void {
    const key = fieldKey(input.scope, input.locale, input.field)

    if (valuesEqual(input.before, input.after)) this.changes.delete(key)
    else this.changes.set(key, { kind: 'field', ...input })

    this.emit()
  }

  getField(scope: string, locale: string, field: string): FieldChange | null {
    const change = this.changes.get(fieldKey(scope, locale, field))
    return change?.kind === 'field' ? change : null
  }

  setImage(input: Omit<ImageChange, 'kind'>): void {
    // An upload that only accompanies another change is told apart by its file:
    // its `field` is a position in a list, which moves.
    const key = input.uploadOnly
      ? `upload:${input.path}`
      : imageKey(input.scope, input.locale, input.field)

    this.changes.set(key, { kind: 'image', ...input })
    this.emit()
  }

  getImage(scope: string, locale: string, field: string): ImageChange | null {
    const change = this.changes.get(imageKey(scope, locale, field))
    return change?.kind === 'image' ? change : null
  }

  createItem(input: Omit<ItemCreateChange, 'kind'>): void {
    this.changes.set(createKey(input.collection, input.locale, input.slug), {
      kind: 'item-create',
      ...input,
    })
    this.emit()
  }

  /** Deleting an item created in this session simply undoes the creation. */
  deleteItem(collection: string, locale: string, slug: string): void {
    const pendingCreate = createKey(collection, locale, slug)

    if (this.changes.has(pendingCreate)) {
      this.changes.delete(pendingCreate)
      this.changes.delete(draftKey(collection, locale, slug))
      for (const key of [...this.changes.keys()]) {
        if (key.startsWith(`field:${locale}:`) && key.includes(`/${slug}:`)) {
          this.changes.delete(key)
        }
      }
    } else {
      this.changes.set(deleteKey(collection, locale, slug), {
        kind: 'item-delete',
        collection,
        locale,
        slug,
      })
    }

    this.emit()
  }

  /**
   * Gives an existing item a new address. `slug` stays the one it is published
   * under; naming that again drops the rename.
   */
  renameItem(collection: string, locale: string, slug: string, nextSlug: string): void {
    const key = renameKey(collection, locale, slug)

    if (slug === nextSlug) this.changes.delete(key)
    else this.changes.set(key, { kind: 'item-rename', collection, locale, slug, nextSlug })

    this.emit()
  }

  setItemDraft(collection: string, locale: string, slug: string, draft: boolean): void {
    const pendingCreate = this.changes.get(createKey(collection, locale, slug))

    // A not-yet-created item carries its own draft flag; no separate change.
    if (pendingCreate?.kind === 'item-create') {
      this.changes.set(createKey(collection, locale, slug), {
        ...pendingCreate,
        values: { ...pendingCreate.values, ...(draft ? { _draft: true } : {}) },
      })
    } else {
      this.changes.set(draftKey(collection, locale, slug), {
        kind: 'item-draft',
        collection,
        locale,
        slug,
        draft,
      })
    }

    this.emit()
  }

  getItemDraft(collection: string, locale: string, slug: string): boolean | null {
    const change = this.changes.get(draftKey(collection, locale, slug))
    return change?.kind === 'item-draft' ? change.draft : null
  }

  reorderItems(collection: string, locale: string, order: readonly string[]): void {
    this.changes.set(reorderKey(collection, locale), {
      kind: 'item-reorder',
      collection,
      locale,
      order: [...order],
    })
    this.emit()
  }

  list(): Change[] {
    this.snapshot ??= [...this.changes.values()]
    return this.snapshot
  }

  get size(): number {
    return this.changes.size
  }

  get isEmpty(): boolean {
    return this.changes.size === 0
  }

  /** Changes touching one scope, for the "n changes on this page" preview. */
  forScope(scope: string, locale: string): Change[] {
    return this.list().filter(
      (change) =>
        (change.kind === 'field' || change.kind === 'image') &&
        change.scope === scope &&
        change.locale === locale,
    )
  }

  clear(): void {
    this.changes.clear()
    this.emit()
  }

  toRequest(baseSha: string | null, message?: string): PublishRequest {
    return {
      changes: this.list(),
      baseSha,
      ...(message === undefined ? {} : { message }),
    }
  }
}
