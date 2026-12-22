import type { FieldSchema } from '../../config/index.js'
import { inferSchema, isLockedBy, labelFor, readPath, valuesEqual, type FieldValue, type ValueRecord } from '../../core/fields.js'
import { collectImageNodes, isImageNode, isRemoteSrc } from '../../core/images.js'
import { itemHref } from '../../core/links.js'
import { collectionItemScope, joinPath, mirrorUrl } from '../../core/paths.js'
import {
  createDraftStore,
  describeProblem,
  type DraftStatus,
  type DraftStorage,
  type FieldContext,
  type Problem,
} from '../../ui/index.js'
import { ApiError, EditorApi } from '../api.js'
import { Changeset, changeKey } from '../changeset.js'
import type {
  Change,
  EditorBootConfig,
  EditorCollection,
  ImageChange,
  PublishConflict,
  StudioCollection,
  StudioIndex,
  StudioItem,
} from '../types.js'
import { describeChange, type ChangeDescription } from './describe.js'

type Upload = Parameters<FieldContext['onUpload']>[0]
export type Undo = () => void

export interface EditorSessionOptions {
  readonly boot: EditorBootConfig
  /** Injected in tests. */
  readonly api?: EditorApi
  readonly storage?: DraftStorage
  readonly debounceMs?: number
}

export interface SessionState {
  /** What a client would call a change; uploads that belong to one are left out. */
  readonly changes: readonly Change[]
  readonly count: number
  readonly saveStatus: DraftStatus
  /** False until pending changes from an earlier visit have been read. */
  readonly ready: boolean
  readonly publishing: boolean
  readonly conflicts: readonly PublishConflict[]
  /** True once the server has said so; `signInHref` leads back to this page. */
  readonly signedOut: boolean
  /** Published content per locale, as far as it has been asked for. */
  readonly indexes: Readonly<Record<string, StudioIndex | undefined>>
  readonly indexProblems: Readonly<Record<string, Problem | undefined>>
}

export type PublishOutcome =
  | { readonly ok: true; readonly live: 'now' | 'after-build' }
  | { readonly ok: false; readonly problem: Problem; readonly conflicts: readonly PublishConflict[] }

export interface ItemState {
  readonly created: boolean
  readonly deleted: boolean
  /** Counting what is pending. */
  readonly hidden: boolean
  /** The pending new address, if there is one. */
  readonly movedTo: string | null
  /** How many of its fields have pending edits. */
  readonly edits: number
}

/** An item with everything pending applied, including ones not published yet. */
export interface SessionItem extends StudioItem {
  readonly state: ItemState
}

export interface FieldInfo {
  readonly label: string
  /** Null when only a developer can change it; `locked` is then true. */
  readonly schema: FieldSchema | null
  /** As published. Null when empty. */
  readonly value: FieldValue
  /** True when `value` is borrowed from the default locale. */
  readonly inherited: boolean
  readonly locked: boolean
}

export interface ValueEdit {
  readonly scope: string
  readonly locale: string
  readonly field: string
  /** The published value the client was looking at. */
  readonly before: FieldValue
  readonly after: FieldValue
  readonly schema: FieldSchema | null
}

export interface NewItem {
  readonly collection: string
  readonly locale: string
  readonly slug: string
  /** `_draft: true` keeps it hidden. */
  readonly values: ValueRecord
}

/** Every method that takes something away returns how to bring it back. */
export interface EditorSession {
  readonly boot: EditorBootConfig
  readonly api: EditorApi
  readonly changeset: Changeset
  readonly signInHref: () => string
  readonly subscribe: (listener: () => void) => () => void
  readonly getState: () => SessionState

  /** Reads all published content of a locale, once unless `fresh`. */
  readonly loadIndex: (locale: string, options?: { fresh?: boolean }) => Promise<StudioIndex | null>
  readonly fieldInfo: (scope: string, locale: string, field: string) => FieldInfo | null
  /** What a page should show although it was rendered with something else. */
  readonly latestValue: (scope: string, locale: string, field: string) => FieldValue | undefined
  readonly valueOf: (scope: string, locale: string, field: string, original?: FieldValue) => FieldValue
  readonly isChanged: (scope: string, locale: string, field: string) => boolean
  readonly setValue: (edit: ValueEdit) => Undo
  readonly fieldContext: (scope: string, locale: string) => FieldContext
  readonly revert: (change: Change) => Undo
  readonly revertField: (scope: string, locale: string, field: string) => Undo
  readonly revertAll: () => Undo
  readonly describe: (change: Change) => ChangeDescription

  readonly collection: (name: string, locale: string) => EditorCollection | StudioCollection | null
  readonly itemScope: (collection: string, slug: string) => string
  /** Where images go while a new item has no address yet; `createItem` moves them. */
  readonly newItemScope: (collection: string) => string
  readonly addressOf: (scope: string) => { readonly collection: string; readonly slug: string } | null
  readonly items: (collection: string, locale: string) => readonly SessionItem[]
  readonly itemState: (collection: string, locale: string, slug: string) => ItemState
  readonly createItem: (item: NewItem) => Undo
  readonly deleteItem: (collection: string, locale: string, slug: string) => Undo
  readonly renameItem: (collection: string, locale: string, slug: string, nextSlug: string) => Undo
  readonly setHidden: (collection: string, locale: string, slug: string, hidden: boolean) => Undo
  /** An empty order goes back to the automatic one. */
  readonly reorder: (collection: string, locale: string, order: readonly string[]) => Undo

  readonly publish: () => Promise<PublishOutcome>
  readonly resolveConflict: (conflict: PublishConflict, keep: 'mine' | 'theirs') => void
  /** Runs after publishing, in this tab or another one. */
  readonly onPublished: (listener: () => void) => () => void
  /** Pending changes stay in the browser and are back after signing in again. */
  readonly signOut: () => Promise<void>
  readonly close: () => void
}

const KINDS = new Set<string>([
  'field',
  'image',
  'item-create',
  'item-delete',
  'item-rename',
  'item-draft',
  'item-reorder',
])

const isChange = (value: unknown): value is Change =>
  typeof value === 'object' && value !== null && KINDS.has(String((value as { kind?: unknown }).kind))

const isAccompanying = (change: Change): boolean => change.kind === 'image' && change.uploadOnly === true

function mimeOf(filename: string): string {
  const extension = filename.split('.').at(-1)!.toLowerCase()
  return `image/${extension === 'jpg' ? 'jpeg' : extension}`
}

/** The image a pending change leads to, as an input wants to see it. */
export function imageOf(change: ImageChange): FieldValue {
  return {
    ...(typeof change.original === 'object' && change.original !== null ? change.original : {}),
    _type: 'image',
    src: change.filename,
    alt: change.alt,
    width: change.width > 0 ? change.width : null,
    height: change.height > 0 ? change.height : null,
  }
}

const beforeOf = (change: Change): FieldValue => {
  if (change.kind === 'field') return change.before
  if (change.kind !== 'image') return null
  return change.original ?? (change.before === null ? null : { _type: 'image', src: change.before })
}

const afterOf = (change: Change): FieldValue | undefined => {
  if (change.kind === 'field') return change.after
  return change.kind === 'image' ? imageOf(change) : undefined
}

const slot = (scope: string, locale: string, name: string): string => `${locale}|${scope}|${name}`

export function createEditorSession(options: EditorSessionOptions): EditorSession {
  const { boot } = options
  const api = options.api ?? new EditorApi(boot.apiPath)
  const changeset = new Changeset()
  const drafts = createDraftStore<Change>({
    key: { apiPath: boot.apiPath, user: boot.user.login },
    keyOf: changeKey,
    isChange,
    ...(options.storage ? { storage: options.storage } : {}),
    ...(options.debounceMs === undefined ? {} : { debounceMs: options.debounceMs }),
  })

  const listeners = new Set<() => void>()
  const publishedListeners = new Set<() => void>()
  const uploads = new Map<string, Upload>()
  /** What was published from here; the page and the index may lag behind it. */
  const published = new Map<string, FieldValue>()
  const loading = new Map<string, Promise<StudioIndex | null>>()
  /** Asks only the newest request for a locale to answer. */
  const turns = new Map<string, number>()
  let baseSha = boot.baseSha
  let closed = false

  let state: SessionState = {
    changes: [],
    count: 0,
    saveStatus: 'saved',
    ready: false,
    publishing: false,
    conflicts: [],
    signedOut: false,
    indexes: {},
    indexProblems: {},
  }

  const update = (patch: Partial<SessionState>): void => {
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  }

  const fail = (cause: unknown): Problem => {
    const problem = describeProblem(cause)
    if (problem.action === 'sign-in') update({ signedOut: true })
    return problem
  }

  // --- pending changes, kept in the browser ------------------------------------

  changeset.subscribe(() => {
    const changes = changeset.list().filter((change) => !isAccompanying(change))
    update({ changes, count: changes.length })
    drafts.save(changeset.list())
  })

  drafts.subscribe(() => {
    const { status, ready } = drafts.getSnapshot()
    if (status !== state.saveStatus || ready !== state.ready) update({ saveStatus: status, ready })
  })

  const restore = (changes: readonly Change[]): void => {
    for (const change of changes) {
      if (change.kind !== 'image' || change.data === '') continue
      uploads.set(slot(change.scope, change.locale, change.filename), {
        filename: change.filename,
        base64: change.data,
        dataUrl: `data:${mimeOf(change.filename)};base64,${change.data}`,
        width: change.width,
        height: change.height,
        bytes: Math.floor((change.data.length * 3) / 4),
      })
    }
    changeset.load(changes)
  }

  drafts.onRestore((snapshot) => restore(snapshot.changes))
  void drafts.load()

  const channel =
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`copy-ink:published:${boot.apiPath}`)
  if (channel) channel.onmessage = () => afterPublish()

  const onBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (state.saveStatus === 'unsaved' && state.count > 0) event.preventDefault()
  }
  if (typeof window !== 'undefined') window.addEventListener('beforeunload', onBeforeUnload)

  // --- published content ---------------------------------------------------------

  const loadIndex: EditorSession['loadIndex'] = (locale, { fresh = false } = {}) => {
    const running = loading.get(locale)
    if (running && !fresh) return running

    const turn = (turns.get(locale) ?? 0) + 1
    turns.set(locale, turn)

    const request = api.studio(locale).then(
      (index) => {
        if (turns.get(locale) !== turn || closed) return state.indexes[locale] ?? index
        // From here on the index knows better than what was sent from here.
        for (const key of [...published.keys()]) if (key.startsWith(`${locale}|`)) published.delete(key)
        update({
          signedOut: false,
          indexes: { ...state.indexes, [locale]: index },
          indexProblems: { ...state.indexProblems, [locale]: undefined },
        })
        return index
      },
      (cause: unknown) => {
        if (turns.get(locale) === turn && !closed) {
          loading.delete(locale)
          update({ indexProblems: { ...state.indexProblems, [locale]: fail(cause) } })
        }
        return null
      },
    )

    loading.set(locale, request)
    return request
  }

  const pathOf = (collection: EditorCollection): string => collection.path ?? `_collections/${collection.name}`

  const collectionOf: EditorSession['collection'] = (name, locale) =>
    state.indexes[locale]?.collections.find((entry) => entry.name === name) ??
    boot.collections.find((entry) => entry.name === name) ??
    null

  const itemScope: EditorSession['itemScope'] = (name, slug) => {
    const collection = boot.collections.find((entry) => entry.name === name)
    return collectionItemScope(collection ? pathOf(collection) : `_collections/${name}`, slug)
  }

  const addressOf: EditorSession['addressOf'] = (scope) => {
    for (const collection of boot.collections) {
      const prefix = `${pathOf(collection)}/`
      const slug = scope.startsWith(prefix) ? scope.slice(prefix.length) : ''
      if (slug !== '' && !slug.includes('/')) return { collection: collection.name, slug }
    }
    return null
  }

  const publishedItem = (name: string, locale: string, slug: string): StudioItem | null =>
    state.indexes[locale]?.collections
      .find((entry) => entry.name === name)
      ?.items.find((item) => item.slug === slug) ?? null

  const fieldInfo: EditorSession['fieldInfo'] = (scope, locale, field) => {
    const index = state.indexes[locale]
    const recent = published.get(slot(scope, locale, field))
    const address = addressOf(scope)

    if (address) {
      const fields = collectionOf(address.collection, locale)?.fields ?? {}
      const declared = Object.hasOwn(fields, field) ? fields[field]! : null
      const item = publishedItem(address.collection, locale, address.slug)
      if (!item && !changeset.getItemCreate(address.collection, locale, address.slug)) return null

      const value =
        recent === undefined ? ((readPath(item?.values, field.split('.')) ?? null) as FieldValue) : recent
      const schema: FieldSchema | null =
        declared ?? (value === null || value === '' ? { type: 'text' } : inferSchema(value))
      return {
        label: labelFor(field, schema),
        schema,
        value,
        inherited: recent === undefined && (item?.inherited.includes(field) ?? false),
        locked: schema === null || schema.editable === false || isLockedBy(item?.locked, field),
      }
    }

    const found = index?.pages.find((page) => page.scope === scope)?.fields.find((entry) => entry.field === field)
    if (!found) return null
    return recent === undefined ? found : { ...found, value: recent, inherited: false }
  }

  // --- images ---------------------------------------------------------------------

  const mirrorOf = (scope: string, locale: string): string => {
    const address = addressOf(scope)
    return joinPath(
      boot.mirrorBases[locale] ?? '',
      address ? `_collections/${address.collection}/${address.slug}` : scope,
    )
  }

  /** A translation may keep using the original's picture without a copy of it. */
  const isOriginals = (scope: string, locale: string, src: string): boolean => {
    if (locale === boot.defaultLocale) return false
    const address = addressOf(scope)
    const index = state.indexes[boot.defaultLocale]
    const values = address
      ? publishedItem(address.collection, boot.defaultLocale, address.slug)?.values
      : index?.pages.find((page) => page.scope === scope)?.fields.map((entry) => entry.value)
    return collectImageNodes(values).some((node) => node.src === src)
  }

  const imageUrl = (scope: string, locale: string, src: string): string | null => {
    if (src === '') return null
    const upload = uploads.get(slot(scope, locale, src))
    if (upload) return upload.dataUrl
    if (isRemoteSrc(src) || src.startsWith('/')) return src
    return mirrorUrl(mirrorOf(scope, isOriginals(scope, locale, src) ? boot.defaultLocale : locale), src)
  }

  const contexts = new Map<string, FieldContext>()
  const fieldContext: EditorSession['fieldContext'] = (scope, locale) => {
    const key = `${locale}|${scope}`
    let context = contexts.get(key)
    if (!context) {
      context = {
        allowedHosts: boot.allowedHosts,
        maxUploadBytes: boot.maxUploadBytes,
        imageUrl: (src) => imageUrl(scope, locale, src),
        onUpload: (upload) => void uploads.set(slot(scope, locale, upload.filename), upload),
      }
      contexts.set(key, context)
    }
    return context
  }

  const uploadChange = (scope: string, locale: string, field: string, upload: Upload): Omit<ImageChange, 'kind'> => ({
    scope,
    locale,
    field,
    before: null,
    path: joinPath(mirrorOf(scope, locale), upload.filename),
    filename: upload.filename,
    width: upload.width,
    height: upload.height,
    alt: '',
    data: upload.base64,
  })

  /** Sends along exactly the files that lists and new items still mention. */
  const syncUploads = (scope: string, locale: string): void => {
    const address = addressOf(scope)
    const used = new Map<string, string>()

    for (const change of changeset.list()) {
      if (change.kind === 'field' && change.scope === scope && change.locale === locale) {
        for (const node of collectImageNodes(change.after)) used.set(node.src, change.field)
      } else if (
        change.kind === 'item-create' &&
        change.collection === address?.collection &&
        change.slug === address.slug &&
        change.locale === locale
      ) {
        for (const [field, value] of Object.entries(change.values)) {
          for (const node of collectImageNodes(value)) used.set(node.src, field)
        }
      }
    }

    for (const change of changeset.list()) {
      if (change.kind === 'image' && change.uploadOnly && change.scope === scope && change.locale === locale) {
        if (!used.has(change.filename)) changeset.remove(change)
      }
    }

    for (const [src, field] of used) {
      const upload = uploads.get(slot(scope, locale, src))
      if (upload) changeset.setImage({ ...uploadChange(scope, locale, field, upload), uploadOnly: true })
    }
  }

  // --- fields -----------------------------------------------------------------------

  const pendingFor = (scope: string, locale: string, field: string): Change | null =>
    changeset.getField(scope, locale, field) ?? changeset.getImage(scope, locale, field)

  const createFor = (scope: string, locale: string) => {
    const address = addressOf(scope)
    return address ? changeset.getItemCreate(address.collection, locale, address.slug) : null
  }

  const valueOf: EditorSession['valueOf'] = (scope, locale, field, original) => {
    const change = pendingFor(scope, locale, field)
    if (change) return afterOf(change) ?? null
    const created = createFor(scope, locale)
    if (created) return created.values[field] ?? null
    return original ?? fieldInfo(scope, locale, field)?.value ?? null
  }

  const latestValue: EditorSession['latestValue'] = (scope, locale, field) => {
    const change = pendingFor(scope, locale, field)
    if (change) return afterOf(change)
    return published.get(slot(scope, locale, field))
  }

  const setValue: EditorSession['setValue'] = (edit) => {
    const { scope, locale, field, after, schema } = edit

    return changeset.undoable(() => {
      const created = createFor(scope, locale)
      if (created) {
        changeset.createItem({ ...created, values: { ...created.values, [field]: after } })
        syncUploads(scope, locale)
        return
      }

      // The first look at the value is what a conflict is judged by.
      const pending = pendingFor(scope, locale, field)
      const before = pending ? beforeOf(pending) : edit.before
      if (pending) changeset.remove(pending)
      if (valuesEqual(before, after)) {
        syncUploads(scope, locale)
        return
      }

      if (schema?.type === 'image' && isImageNode(after)) {
        const upload = uploads.get(slot(scope, locale, after.src))
        changeset.setImage({
          scope,
          locale,
          field,
          before: isImageNode(before) ? before.src : null,
          original: before,
          filename: after.src,
          path: '',
          data: '',
          ...(upload ? { path: joinPath(mirrorOf(scope, locale), upload.filename), data: upload.base64 } : {}),
          width: after.width ?? 0,
          height: after.height ?? 0,
          alt: after.alt ?? '',
        })
      } else {
        changeset.setField({ scope, locale, field, before, after })
      }
      syncUploads(scope, locale)
    })
  }

  const revert: EditorSession['revert'] = (change) =>
    changeset.undoable(() => {
      if (change.kind === 'item-create') {
        const scope = itemScope(change.collection, change.slug)
        changeset.deleteItem(change.collection, change.locale, change.slug, scope)
        return
      }
      changeset.remove(change)
      if (change.kind === 'field' || change.kind === 'image') syncUploads(change.scope, change.locale)
    })

  // --- items -------------------------------------------------------------------------

  const itemState: EditorSession['itemState'] = (collection, locale, slug) => {
    const scope = itemScope(collection, slug)
    const created = changeset.getItemCreate(collection, locale, slug)
    const own = changeset
      .list()
      .filter((change) => 'slug' in change && change.collection === collection && change.locale === locale && change.slug === slug)
    const rename = own.find((change) => change.kind === 'item-rename')

    return {
      created: created !== null,
      deleted: own.some((change) => change.kind === 'item-delete'),
      hidden: created
        ? created.values._draft === true
        : (changeset.getItemDraft(collection, locale, slug) ??
          publishedItem(collection, locale, slug)?.status === 'hidden'),
      movedTo: rename?.kind === 'item-rename' ? rename.nextSlug : null,
      edits: changeset.forScope(scope, locale).filter((change) => !isAccompanying(change)).length,
    }
  }

  const pendingOrder = (collection: string, locale: string): readonly string[] | null => {
    const change = changeset
      .list()
      .find((entry) => entry.kind === 'item-reorder' && entry.collection === collection && entry.locale === locale)
    return change?.kind === 'item-reorder' ? change.order : null
  }

  const titleOf = (collection: EditorCollection | null, values: ValueRecord, slug: string): string => {
    const title = collection ? values[collection.slugFrom] : null
    return typeof title === 'string' && title.trim() !== '' ? title : labelFor(slug)
  }

  const items: EditorSession['items'] = (name, locale) => {
    const collection = collectionOf(name, locale)
    const known = collection && 'items' in collection ? collection.items : []

    const existing = known.map((item): SessionItem => {
      const values: Record<string, FieldValue> = { ...item.values }
      for (const change of changeset.forScope(itemScope(name, item.slug), locale)) {
        if (isAccompanying(change) || !('field' in change) || change.field.includes('.')) continue
        values[change.field] = afterOf(change) ?? null
      }
      const status = itemState(name, locale, item.slug)
      return {
        ...item,
        values,
        title: titleOf(collection, values, item.slug),
        status: status.hidden ? 'hidden' : 'live',
        state: status,
      }
    })

    // New ones lead, where a client who just made one will look for it.
    const created = changeset.list().flatMap((change): SessionItem[] => {
      if (change.kind !== 'item-create' || change.collection !== name || change.locale !== locale) return []
      const { _draft, ...values } = change.values
      return [
        {
          slug: change.slug,
          title: titleOf(collection, values, change.slug),
          status: _draft === true ? 'hidden' : 'live',
          // There is no page to open until it has been published.
          href: null,
          order: null,
          values,
          inherited: [],
          locked: [],
          translated: true,
          state: itemState(name, locale, change.slug),
        },
      ]
    })

    const all = [...created, ...existing]
    const order = pendingOrder(name, locale)
    if (!order || order.length === 0) return all

    // Where the site puts what has no place yet, except that a new one leads.
    const orderBy = collection && 'items' in collection ? collection.orderBy : null
    const position = (item: SessionItem): number => {
      const index = order.indexOf(item.slug)
      if (index !== -1) return index
      return item.state.created || orderBy ? -1 : order.length
    }
    return all.sort((a, b) => position(a) - position(b))
  }

  const moveUploads = (from: string, to: string, locale: string): void => {
    for (const [key, upload] of [...uploads]) {
      if (key.startsWith(slot(from, locale, ''))) uploads.set(slot(to, locale, upload.filename), upload)
    }
  }

  const newItemScope: EditorSession['newItemScope'] = (collection) => itemScope(collection, '~new')

  const createItem: EditorSession['createItem'] = (item) => {
    const scope = itemScope(item.collection, item.slug)
    moveUploads(newItemScope(item.collection), scope, item.locale)

    return changeset.undoable(() => {
      changeset.createItem(item)
      syncUploads(scope, item.locale)
    })
  }

  const renameItem: EditorSession['renameItem'] = (collection, locale, slug, nextSlug) => {
    const created = changeset.getItemCreate(collection, locale, slug)
    if (!created) return changeset.undoable(() => changeset.renameItem(collection, locale, slug, nextSlug))
    if (slug === nextSlug) return () => {}

    moveUploads(itemScope(collection, slug), itemScope(collection, nextSlug), locale)
    return changeset.undoable(() => {
      const order = pendingOrder(collection, locale)
      changeset.deleteItem(collection, locale, slug, itemScope(collection, slug))
      changeset.createItem({ ...created, slug: nextSlug })
      syncUploads(itemScope(collection, nextSlug), locale)
      if (order) {
        changeset.reorderItems(collection, locale, order.map((entry) => (entry === slug ? nextSlug : entry)))
      }
    })
  }

  const reorder: EditorSession['reorder'] = (name, locale, order) =>
    changeset.undoable(() => {
      const collection = collectionOf(name, locale)
      const current = collection && 'items' in collection ? collection : null
      const published = current?.items.map((item) => item.slug) ?? []

      const unchanged =
        current !== null &&
        (order.length === 0
          ? !current.manualOrder
          : current.manualOrder && valuesEqual(order as string[], published))

      changeset.reorderItems(name, locale, order)
      if (!unchanged) return
      const change = changeset
        .list()
        .find((entry) => entry.kind === 'item-reorder' && entry.collection === name && entry.locale === locale)
      if (change) changeset.remove(change)
    })

  // --- publishing -----------------------------------------------------------------------

  /** Whoever published: what is known about the site is out of date now. */
  function afterPublish(): void {
    for (const locale of Object.keys(state.indexes)) void loadIndex(locale, { fresh: true })
    for (const listener of publishedListeners) listener()
  }

  /** Drops what was sent. Whatever was edited meanwhile now builds on it. */
  const settle = (sent: readonly Change[]): void =>
    changeset.batch(() => {
      const current = new Map(changeset.list().map((change) => [changeKey(change), change]))

      for (const change of sent) {
        const now = current.get(changeKey(change))
        const value = afterOf(change)
        if (value !== undefined && !isAccompanying(change) && 'field' in change) {
          published.set(slot(change.scope, change.locale, change.field), value)
        }
        if (!now) continue

        changeset.remove(now)
        if (valuesEqual(now, change)) continue

        if (now.kind === 'field') changeset.set({ ...now, before: value ?? null })
        else if (now.kind === 'image' && change.kind === 'image') {
          changeset.set({ ...now, before: change.filename, original: imageOf(change) })
        } else if (now.kind === 'item-create' && change.kind === 'item-create') {
          for (const field of new Set([...Object.keys(now.values), ...Object.keys(change.values)])) {
            if (field === '_draft') continue
            changeset.setField({
              scope: itemScope(now.collection, now.slug),
              locale: now.locale,
              field,
              before: change.values[field] ?? null,
              after: now.values[field] ?? null,
            })
          }
        } else changeset.set(now)
      }
    })

  const publish: EditorSession['publish'] = async () => {
    if (state.publishing) return { ok: false, problem: describeProblem({ code: 'EMPTY' }), conflicts: [] }

    const sent = changeset.list()
    update({ publishing: true, conflicts: [] })

    try {
      const { changes, ...request } = changeset.toRequest(baseSha)
      const result = await api.publish({
        ...request,
        // Only for the review; half a megabyte of it would be no help to anyone.
        changes: changes.map((change) => {
          if (change.kind !== 'image') return change
          const { original: _, ...rest } = change
          return rest
        }),
      })
      if (!result.ok) throw new ApiError(502, result.error ?? '', result.code, result.conflicts)

      // Kept with the drafts, so another tab continues from the same commit.
      if (typeof result.commitSha === 'string') baseSha = result.commitSha
      settle(sent)
      await drafts.flush()
      channel?.postMessage('published')
      afterPublish()
      return { ok: true, live: boot.live ?? 'after-build' }
    } catch (cause) {
      const conflicts = cause instanceof ApiError ? cause.conflicts : []
      const problem = fail(cause)
      update({ conflicts })
      return { ok: false, problem, conflicts }
    } finally {
      update({ publishing: false })
    }
  }

  const conflicting = (conflict: PublishConflict): Change[] => {
    if (conflict.field !== null) {
      const change = pendingFor(conflict.scope, conflict.locale, conflict.field)
      return change ? [change] : []
    }

    const address = addressOf(conflict.scope)
    return changeset.list().filter((change) => {
      if (change.locale !== conflict.locale) return false
      if (change.kind === 'field' || change.kind === 'image') return change.scope === conflict.scope
      return 'slug' in change && change.collection === address?.collection && change.slug === address.slug
    })
  }

  const resolveConflict: EditorSession['resolveConflict'] = (conflict, keep) => {
    changeset.batch(() => {
      for (const change of conflicting(conflict)) {
        const { theirs } = conflict
        // There is nothing left to put "mine" into when the item is gone.
        if (keep === 'theirs' || conflict.field === null) {
          changeset.remove(change)
          if (conflict.field !== null) published.set(slot(conflict.scope, conflict.locale, conflict.field), theirs)
        } else if (change.kind === 'field') {
          changeset.setField({ ...change, before: theirs })
        } else if (change.kind === 'image') {
          changeset.set({ ...change, before: isImageNode(theirs) ? theirs.src : null, original: theirs })
        }
      }
      syncUploads(conflict.scope, conflict.locale)
    })
    update({ conflicts: state.conflicts.filter((entry) => entry !== conflict) })
    if (state.indexes[conflict.locale]) void loadIndex(conflict.locale, { fresh: true })
  }

  const session: EditorSession = {
    boot,
    api,
    changeset,
    signInHref: () => {
      const here = typeof location === 'undefined' ? '/' : `${location.pathname}${location.search}${location.hash}`
      return `${boot.apiPath}/auth/signin?next=${encodeURIComponent(here)}`
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getState: () => state,
    loadIndex,
    fieldInfo,
    latestValue,
    valueOf,
    isChanged: (scope, locale, field) => pendingFor(scope, locale, field) !== null,
    setValue,
    fieldContext,
    revert,
    revertField: (scope, locale, field) => {
      const change = pendingFor(scope, locale, field)
      return change ? revert(change) : () => {}
    },
    revertAll: () => changeset.undoable(() => changeset.clear()),
    describe: (change) =>
      describeChange(change, {
        defaultLocale: boot.defaultLocale,
        locales: boot.locales,
        index: state.indexes[change.locale] ?? null,
        addressOf,
        collection: (name) => collectionOf(name, change.locale),
        fieldInfo,
        titleOf: (name, slug) => {
          const created = changeset.getItemCreate(name, change.locale, slug)
          const values = created?.values ?? publishedItem(name, change.locale, slug)?.values ?? {}
          return titleOf(collectionOf(name, change.locale), values, slug)
        },
        hrefOf: (name, slug) => {
          const route = collectionOf(name, change.locale)?.route
          const pending = changeset.getItemCreate(name, change.locale, slug)
          return route && !pending ? itemHref(route, slug, change.locale, boot.defaultLocale) : null
        },
      }),
    collection: collectionOf,
    itemScope,
    newItemScope,
    addressOf,
    items,
    itemState,
    createItem,
    deleteItem: (collection, locale, slug) =>
      changeset.undoable(() => changeset.deleteItem(collection, locale, slug, itemScope(collection, slug))),
    renameItem,
    setHidden: (collection, locale, slug, hidden) =>
      changeset.undoable(() => changeset.setItemDraft(collection, locale, slug, hidden)),
    reorder,
    publish,
    resolveConflict,
    onPublished: (listener) => {
      publishedListeners.add(listener)
      return () => publishedListeners.delete(listener)
    },
    signOut: async () => {
      await drafts.flush()
      try {
        await api.signOut()
      } catch (cause) {
        throw fail(cause)
      }
      update({ signedOut: true })
    },
    close: () => {
      closed = true
      drafts.close()
      channel?.close()
      listeners.clear()
      publishedListeners.clear()
      if (typeof window !== 'undefined') window.removeEventListener('beforeunload', onBeforeUnload)
    },
  }

  return session
}
