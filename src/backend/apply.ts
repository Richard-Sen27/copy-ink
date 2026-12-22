import type { ResolvedConfig } from '../config/resolve.js'
import type { ContentStore } from '../content/store.js'
import { CopyInkError } from '../core/errors.js'
import { isRecord, readPath, valuesEqual, type FieldValue } from '../core/fields.js'
import { isImageNode } from '../core/images.js'
import { isMissingValue, parseFieldPath, type ContentData } from '../core/path-expr.js'
import { normaliseScope } from '../core/paths.js'
import {
  createContentDocument,
  deleteDocumentValue,
  documentToData,
  parseContentDocument,
  serialiseDocument,
  type ContentDocument,
} from '../core/yaml.js'
import type { Change, FieldChange, ImageChange, PublishConflict } from '../editor/types.js'
import { writeValue } from './merge.js'
import type { FileChange } from './types.js'
import {
  assertImageSource,
  assertPublishable,
  assertSafeWritePath,
  assertUnlocked,
  checkedItemValues,
  checkedValue,
  schemaForWrite,
  type FieldTarget,
} from './validate.js'

export interface ApplyContext {
  /** Has to read the content the commit will be based on, not merely a copy of it. */
  readonly store: ContentStore
  readonly config: ResolvedConfig
  /**
   * Collects what changed under the client as `conflicts` instead of writing
   * over it. Off, every change is applied as given.
   */
  readonly detectConflicts?: boolean
}

export interface AppliedChanges {
  readonly files: FileChange[]
  readonly summary: string
  readonly conflicts: PublishConflict[]
}

interface PendingDocument {
  readonly doc: ContentDocument
  /** The content before this publish, which conflicts are judged against. */
  readonly base: ContentData
  /** How the untouched document serialises; null when it has to be written. */
  readonly baseline: string | null
}

/** Where an item's changes land once deletions, renames and creations are known. */
type ItemTarget =
  | { readonly state: 'present'; readonly slug: string; readonly originalSlug: string }
  | { readonly state: 'gone' }
  | { readonly state: 'missing' }

function imageNodeFor(change: ImageChange, existing: unknown): Record<string, FieldValue> {
  const { width, height, ...previous } = (isRecord(existing) ? existing : {}) as Record<string, FieldValue>

  const node: Record<string, FieldValue> = {
    ...previous,
    _type: 'image',
    src: change.filename,
    alt: change.alt,
  }

  if (change.width > 0 && change.height > 0) {
    node.width = change.width
    node.height = change.height
  } else if (previous.src === change.filename) {
    // Known dimensions outlive an alt-text edit, but say nothing about a
    // different picture.
    if (width !== undefined) node.width = width
    if (height !== undefined) node.height = height
  }

  return node
}

/** The on-page editor reads every value as text, so `"10"` was a look at `10`. */
function sameValue(a: unknown, b: unknown): boolean {
  if (valuesEqual(a, b)) return true
  const scalar = (value: unknown): boolean => value !== null && value !== undefined && typeof value !== 'object'
  return scalar(a) && scalar(b) && String(a) === String(b)
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === ''
}

const sourceOf = (value: unknown): unknown => (isImageNode(value) ? value.src : value)

/**
 * Turns a session's changeset into the file writes for one commit.
 *
 * Every edit touching the same YAML file is applied to a single parsed
 * document, so a page with three edited fields produces one blob, not three.
 *
 * Changes are not simply replayed in order. Deletions, renames and creations
 * settle first which items exist and where; edits then land on whatever each
 * item has become. A client who edits a post, renames it and reorders the list
 * gets all three, whichever they did first.
 */
export function buildFileChanges(changes: readonly Change[], ctx: ApplyContext): AppliedChanges {
  // Nothing here is trusted: the whole changeset is checked before a single
  // path is built from it, so a bad change cannot half-apply.
  assertPublishable(changes, ctx)
  return new Workspace(ctx).apply(changes)
}

class Workspace {
  private readonly documents = new Map<string, PendingDocument>()
  private readonly binaries = new Map<string, FileChange>()
  private readonly removed = new Set<string>()
  private readonly touched = new Set<string>()
  private readonly conflicts: PublishConflict[] = []

  private readonly deleted = new Set<string>()
  private readonly created = new Map<string, number>()
  /** Old item key to new slug, and new item key back to old slug. */
  private readonly renamed = new Map<string, string>()
  private readonly renamedFrom = new Map<string, string>()
  /** Fields already written here, whose current value is the client's own. */
  private readonly written = new Set<string>()

  constructor(private readonly ctx: ApplyContext) {}

  private get store(): ContentStore {
    return this.ctx.store
  }

  apply(changes: readonly Change[]): AppliedChanges {
    this.deleteItems(changes)
    this.renameItems(changes)
    this.createItems(changes)

    for (const [index, change] of changes.entries()) {
      switch (change.kind) {
        case 'field':
          this.applyField(change, index)
          break
        case 'image':
          this.applyImage(change, index)
          break
        case 'item-draft':
          this.applyDraft(change, index)
          break
        case 'item-reorder':
          this.applyOrder(change, index)
          break
      }
    }

    return { files: this.files(), summary: summarise([...this.touched]), conflicts: this.conflicts }
  }

  // --- which items exist ----------------------------------------------------

  private key(collection: string, locale: string, slug: string): string {
    return `${locale}:${collection}:${slug}`
  }

  private exists(collection: string, slug: string, locale: string): boolean {
    return this.store.readSourceAt(this.store.collectionItemPath(collection, slug, locale)) !== null
  }

  private deleteItems(changes: readonly Change[]): void {
    for (const change of changes) {
      if (change.kind !== 'item-delete') continue
      const { collection, slug, locale } = change

      this.deleted.add(this.key(collection, locale, slug))
      this.touched.add(this.store.collection(collection).label)

      // Somebody else deleting it first is the outcome that was asked for.
      if (!this.exists(collection, slug, locale)) continue
      this.removed.add(this.store.collectionItemPath(collection, slug, locale))

      // Orphaned images for a deleted item go with it.
      const mirror = this.store.collectionMirrorFor(collection, slug, locale)
      for (const file of this.store.listMirrorFiles(mirror)) {
        this.removed.add(this.store.publicPath(file))
      }
    }
  }

  private renameItems(changes: readonly Change[]): void {
    const moves: Array<{ to: string; pending: PendingDocument }> = []

    for (const change of changes) {
      if (change.kind !== 'item-rename' || change.slug === change.nextSlug) continue
      const { collection, slug, nextSlug, locale } = change
      const from = this.key(collection, locale, slug)

      if (this.deleted.has(from)) continue
      if (!this.exists(collection, slug, locale)) {
        this.missingItem(collection, slug, locale)
        continue
      }

      if (this.renamed.has(from) || this.renamedFrom.has(this.key(collection, locale, nextSlug))) {
        throw duplicateSlug(collection, nextSlug)
      }

      this.renamed.set(from, nextSlug)
      this.renamedFrom.set(this.key(collection, locale, nextSlug), slug)
      this.touched.add(this.store.collection(collection).label)

      // Loaded before anything is placed, so two items can swap addresses.
      const path = this.store.collectionItemPath(collection, slug, locale)
      const pending = this.load(path)
      this.documents.delete(path)
      this.removed.add(path)
      moves.push({
        to: this.store.collectionItemPath(collection, nextSlug, locale),
        pending: { ...pending, baseline: null },
      })

      const mirror = this.store.collectionMirrorFor(collection, slug, locale)
      const nextMirror = this.store.collectionMirrorFor(collection, nextSlug, locale)
      for (const file of this.store.listMirrorFiles(mirror)) {
        const source = this.store.publicPath(file)
        const target = this.store.publicPath(`${nextMirror}${file.slice(mirror.length)}`)
        this.removed.add(source)
        this.binaries.set(target, {
          path: this.store.toRepoPath(target),
          from: this.store.toRepoPath(source),
        })
      }
    }

    for (const [key, slug] of this.renamedFrom) {
      const [locale, collection, nextSlug] = splitKey(key)
      if (this.exists(collection, nextSlug, locale) && !this.vacated(key)) {
        throw duplicateSlug(collection, nextSlug, slug)
      }
    }

    for (const { to, pending } of moves) this.documents.set(to, pending)
  }

  /** Whether the item that had this address has left it. */
  private vacated(key: string): boolean {
    return this.deleted.has(key) || this.renamed.has(key)
  }

  private createItems(changes: readonly Change[]): void {
    for (const [index, change] of changes.entries()) {
      if (change.kind !== 'item-create') continue
      const { collection, slug, locale } = change
      const key = this.key(collection, locale, slug)

      if (
        this.created.has(key) ||
        this.renamedFrom.has(key) ||
        (this.exists(collection, slug, locale) && !this.vacated(key))
      ) {
        throw duplicateSlug(collection, slug)
      }

      const doc = createContentDocument({})
      for (const [name, value] of Object.entries(checkedItemValues(collection, change.values, this.ctx))) {
        writeValue(doc, [name], value)
      }

      this.created.set(key, index)
      this.documents.set(this.store.collectionItemPath(collection, slug, locale), {
        doc,
        base: {},
        baseline: null,
      })
      this.touched.add(this.store.collection(collection).label)
    }
  }

  private resolveItem(collection: string, slug: string, locale: string, index: number): ItemTarget {
    const key = this.key(collection, locale, slug)

    // Recreating a deleted item starts it afresh: what was done to the old one
    // beforehand went with it.
    const createdAt = this.created.get(key)
    if (createdAt !== undefined && (index > createdAt || !this.vacated(key))) {
      return { state: 'present', slug, originalSlug: slug }
    }

    const next = this.renamed.get(key)
    if (next !== undefined) return { state: 'present', slug: next, originalSlug: slug }

    const previous = this.renamedFrom.get(key)
    if (previous !== undefined) return { state: 'present', slug, originalSlug: previous }

    if (this.deleted.has(key)) return { state: 'gone' }

    // An untranslated item is edited by starting its translation.
    const { localeFallback, defaultLocale } = this.ctx.config
    return this.exists(collection, slug, locale) ||
      (localeFallback === 'default' && this.exists(collection, slug, defaultLocale))
      ? { state: 'present', slug, originalSlug: slug }
      : { state: 'missing' }
  }

  private missingItem(collection: string, slug: string, locale: string): void {
    if (!this.ctx.detectConflicts) {
      throw new CopyInkError('UNKNOWN_ITEM', `No item "${slug}" in "${collection}".`, { collection, slug })
    }

    const scope = `${this.store.collection(collection).path}/${slug}`
    if (this.conflicts.some((entry) => entry.scope === scope && entry.locale === locale && !entry.field)) return
    this.conflicts.push({ scope, locale, field: null, theirs: null })
  }

  // --- edits ------------------------------------------------------------------

  private load(path: string): PendingDocument {
    const existing = this.documents.get(path)
    if (existing) return existing

    const source = this.removed.has(path) ? null : this.store.readSourceAt(path)
    const doc = source === null ? createContentDocument({}) : parseContentDocument(source, path)
    const pending = { doc, base: documentToData(doc), baseline: serialiseDocument(doc) }
    this.documents.set(path, pending)
    return pending
  }

  /** The file a field or image change lands in, or null when it no longer applies. */
  private locate(
    change: FieldChange | ImageChange,
    index: number,
  ): { path: string; pending: PendingDocument; fallback: ContentData; item: ItemTarget | null } | null {
    const scope = normaliseScope(change.scope)
    const { defaultLocale, localeFallback } = this.ctx.config
    const address = this.store.itemForScope(scope)
    const inherits = localeFallback === 'default' && change.locale !== defaultLocale

    if (!address) {
      const path = this.store.writePathFor(scope, change.locale)
      return {
        path,
        pending: this.load(path),
        fallback: inherits ? (this.store.read(scope, defaultLocale)?.data ?? {}) : {},
        item: null,
      }
    }

    const item = this.resolveItem(address.collection, address.slug, change.locale, index)
    if (item.state === 'gone') return null
    if (item.state === 'missing') {
      this.missingItem(address.collection, address.slug, change.locale)
      return null
    }

    const path = this.store.collectionItemPath(address.collection, item.slug, change.locale)
    return {
      path,
      pending: this.load(path),
      fallback: this.inheritedItem(address.collection, item.originalSlug, change.locale),
      item,
    }
  }

  /**
   * True when somebody changed this field since the client looked at it. Only
   * the field itself counts: unrelated commits, even to the same file, do not.
   */
  private conflicted(
    change: FieldChange | ImageChange,
    path: string,
    own: unknown,
    inherited: unknown,
    after: unknown,
  ): boolean {
    const key = `${path}:${change.field}`
    const first = !this.written.has(key)
    this.written.add(key)
    if (!this.ctx.detectConflicts || !first) return false

    const before = change.before ?? null
    if (sameValue(own, before) || sameValue(own, after)) return false
    // They were shown the default locale's value; this locale has none to lose.
    // An explicit `''` is one: it says "nothing here", and somebody wrote it.
    if (isMissingValue(own) && sameValue(inherited, before)) return false

    this.conflicts.push({
      scope: change.scope,
      locale: change.locale,
      field: change.field,
      theirs: (own ?? null) as FieldValue,
    })
    return true
  }

  private applyField(change: FieldChange, index: number): void {
    const at = this.locate(change, index)
    if (!at) return

    const segments = parseFieldPath(change.field)
    const target = this.target(change, at)
    assertUnlocked(target, this.ctx)

    const own = readPath(at.pending.base, segments)
    const inherited = readPath(at.fallback, segments)
    // A new item has no history to conflict with.
    const created = at.pending.baseline === null && Object.keys(at.pending.base).length === 0
    if (!created && this.conflicted(change, at.path, own, inherited, change.after)) return

    const schema = schemaForWrite(target, change.after, this.ctx)
    const value = checkedValue(
      schema,
      change.after,
      { field: change.field, current: [readPath(target.data, segments), inherited] },
      this.ctx.config,
    )

    if (value === null) deleteDocumentValue(at.pending.doc, segments)
    else this.write(at.pending.doc, segments, value, change.field)

    this.touched.add(describeScope(change.scope))
  }

  private applyImage(change: ImageChange, index: number): void {
    const at = this.locate(change, index)
    if (!at) return

    const segments = parseFieldPath(change.field)
    const target = this.target(change, at)
    assertUnlocked(target, this.ctx)

    if (!change.uploadOnly) {
      const own = readPath(at.pending.base, segments)
      const inherited = readPath(at.fallback, segments)
      const created = at.pending.baseline === null && Object.keys(at.pending.base).length === 0

      if (
        !created &&
        this.conflicted(change, at.path, sourceOf(own), sourceOf(inherited), change.filename)
      ) {
        return
      }

      const current = readPath(target.data, segments)
      const previous = isMissingValue(current) ? inherited : current
      const node = imageNodeFor(change, previous)

      if (sourceOf(previous) !== change.filename) {
        assertImageSource(change.filename, change.field, this.ctx.config)
      }

      const schema = schemaForWrite(target, node, this.ctx)
      const undeclared = isEmpty(previous) && schema.type === 'text' && !this.isDeclared(target)
      const value = checkedValue(
        undeclared ? { type: 'image' } : schema,
        node,
        { field: change.field, current: [previous, node] },
        this.ctx.config,
      )
      this.write(at.pending.doc, segments, value, change.field)
    }

    // The image and the YAML that references it land in the same commit.
    if (change.data !== '') {
      const path = this.store.publicPath(this.uploadPath(change, at.item))
      this.removed.delete(path)
      this.binaries.set(path, {
        path: this.store.toRepoPath(path),
        content: change.data,
        encoding: 'base64',
      })
    }

    this.touched.add(describeScope(change.scope))
  }

  private isDeclared({ scope, field }: FieldTarget): boolean {
    const item = this.store.itemForScope(scope)
    const { collections, pages } = this.ctx.config
    const fields = item
      ? collections[item.collection]!.fields
      : Object.hasOwn(pages, scope)
        ? pages[scope]!.fields
        : {}
    return Object.hasOwn(fields, field)
  }

  /** An upload made before a rename follows the item to its new folder. */
  private uploadPath(change: ImageChange, item: ItemTarget | null): string {
    if (item?.state !== 'present' || item.slug === item.originalSlug) return change.path

    const { collection } = this.store.itemForScope(normaliseScope(change.scope))!
    const from = `${this.store.collectionMirrorFor(collection, item.originalSlug, change.locale)}/`
    return change.path.startsWith(from)
      ? `${this.store.collectionMirrorFor(collection, item.slug, change.locale)}/${change.path.slice(from.length)}`
      : change.path
  }

  private target(
    change: FieldChange | ImageChange,
    at: { pending: PendingDocument; fallback: ContentData },
  ): FieldTarget {
    return {
      scope: normaliseScope(change.scope),
      field: change.field,
      data: documentToData(at.pending.doc),
      fallback: at.fallback,
    }
  }

  private write(
    doc: ContentDocument,
    segments: readonly string[],
    value: FieldValue,
    field: string,
  ): void {
    try {
      writeValue(doc, segments, value)
    } catch (cause) {
      if (cause instanceof CopyInkError) throw cause
      // What is left is YAML this cannot reach into, such as an alias.
      throw new CopyInkError('INVALID_CHANGE', `"${field}" cannot be edited here.`, { field })
    }
  }

  private applyDraft(change: Extract<Change, { kind: 'item-draft' }>, index: number): void {
    const item = this.resolveItem(change.collection, change.slug, change.locale, index)
    if (item.state === 'gone') return
    if (item.state === 'missing') {
      this.missingItem(change.collection, change.slug, change.locale)
      return
    }

    const { doc } = this.load(this.store.collectionItemPath(change.collection, item.slug, change.locale))
    const inherited = this.inheritedItem(change.collection, item.originalSlug, change.locale)

    // Absence is the normal state, so unpublishing sets the flag and
    // publishing removes it rather than writing `_draft: false` — except in a
    // translation of a draft, where absence means "hidden, like the original".
    if (change.draft) writeValue(doc, ['_draft'], true)
    else if (inherited._draft === true) writeValue(doc, ['_draft'], false)
    else deleteDocumentValue(doc, ['_draft'])

    this.touched.add(this.store.collection(change.collection).label)
  }

  private applyOrder(change: Extract<Change, { kind: 'item-reorder' }>, index: number): void {
    const { collection, locale } = change
    this.touched.add(this.store.collection(collection).label)

    // A translation then follows whatever order the original has.
    if (change.order.length === 0) {
      for (const { slug } of this.store.listCollectionFiles(collection, locale)) {
        const item = this.resolveItem(collection, slug, locale, index)
        if (item.state !== 'present') continue
        const path = this.store.collectionItemPath(collection, item.slug, locale)
        deleteDocumentValue(this.load(path).doc, ['_order'])
      }
      return
    }

    change.order.forEach((slug, position) => {
      const item = this.resolveItem(collection, slug, locale, index)
      if (item.state !== 'present') return

      const { doc } = this.load(this.store.collectionItemPath(collection, item.slug, locale))
      const own = documentToData(doc)._order
      const current = own ?? this.inheritedItem(collection, item.originalSlug, locale)._order

      // Already there, so an untranslated item needs no file just to say so.
      if (current !== position) writeValue(doc, ['_order'], position)
    })
  }

  /** What an item takes from the default locale; nothing when this is that locale. */
  private inheritedItem(collection: string, slug: string, locale: string): ContentData {
    const { defaultLocale, localeFallback } = this.ctx.config
    if (localeFallback !== 'default' || locale === defaultLocale) return {}
    return this.store.readCollectionItem(collection, slug, defaultLocale)?.data ?? {}
  }

  // --- the result ---------------------------------------------------------------

  private files(): FileChange[] {
    const files: FileChange[] = []

    // Edited files first, then new ones, so a commit reads in that order.
    const documents = [...this.documents]
    const ordered = [
      ...documents.filter(([, { baseline }]) => baseline !== null),
      ...documents.filter(([, { baseline }]) => baseline === null),
    ]

    for (const [path, { doc, baseline }] of ordered) {
      const content = serialiseDocument(doc)
      // Nothing to say: the file already reads this way, or would be an empty one.
      if (content === baseline) continue
      files.push({ path: this.store.toRepoPath(path), content, encoding: 'utf-8' })
    }

    files.push(...this.binaries.values())

    const written = new Set(files.map((file) => file.path))
    for (const path of this.removed) {
      const repoPath = this.store.toRepoPath(path)
      if (!written.has(repoPath)) files.push({ path: repoPath, delete: true })
    }

    for (const file of files) {
      assertSafeWritePath(file.path)
      if (file.from !== undefined) assertSafeWritePath(file.from)
    }

    return files
  }
}

function splitKey(key: string): [locale: string, collection: string, slug: string] {
  return key.split(':') as [string, string, string]
}

function duplicateSlug(collection: string, slug: string, from?: string): CopyInkError {
  return new CopyInkError('DUPLICATE_SLUG', `An item named "${slug}" already exists in "${collection}".`, {
    collection,
    slug,
    ...(from === undefined ? {} : { from }),
  })
}

function describeScope(scope: string): string {
  if (scope === '') return 'home page'
  if (scope === '_global') return 'site-wide content'
  return scope.replace(/^_collections\//, '')
}

function summarise(parts: readonly string[]): string {
  if (parts.length === 0) return 'update content'
  if (parts.length === 1) return `update ${parts[0]}`
  if (parts.length === 2) return `update ${parts[0]} and ${parts[1]}`
  return `update ${parts.length} pages`
}

export interface CommitMessageInput {
  readonly summary: string
  readonly user: { readonly login: string; readonly name: string | null; readonly email: string | null }
}

/** A line break would let a value add trailers of its own. */
function singleLine(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim()
}

const CI_DIRECTIVE = /\[(?:skip ci|ci skip|no ci|skip actions|actions skip)\]/gi

/**
 * A client's own commit subject, or null when they gave none. One line, and
 * without the markers that would keep the site from being rebuilt.
 */
export function commitSubject(message: unknown): string | null {
  if (typeof message !== 'string') return null
  const subject = singleLine((message.split(/\r?\n/)[0] ?? '').replace(CI_DIRECTIVE, '')).slice(0, 100)
  return subject === '' ? null : subject
}

/**
 * Attribution lives in the message body because the commit itself is made by
 * the App installation, not by the client's own GitHub account.
 */
export function buildCommitMessage(input: CommitMessageInput): string {
  const name = singleLine(input.user.name ?? input.user.login)
  const email = singleLine(input.user.email ?? `${input.user.login}@users.noreply.github.com`)

  return [
    `content: ${singleLine(input.summary)}`,
    '',
    `Edited by ${name} <${email}> via copy-ink`,
    `Co-authored-by: ${name} <${email}>`,
    '',
  ].join('\n')
}
