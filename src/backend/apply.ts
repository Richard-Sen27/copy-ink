import type { ResolvedConfig } from '../config/resolve.js'
import type { ContentStore } from '../content/store.js'
import { CopyInkError } from '../core/errors.js'
import { parseFieldPath } from '../core/path-expr.js'
import {
  createContentDocument,
  deleteDocumentValue,
  getPlainValue,
  parseContentDocument,
  serialiseDocument,
  setDocumentValue,
  type ContentDocument,
} from '../core/yaml.js'
import type { Change, ImageChange } from '../editor/types.js'
import type { FileChange } from './types.js'

export interface ApplyContext {
  readonly store: ContentStore
  readonly config: ResolvedConfig
}

interface PendingDocument {
  readonly path: string
  readonly doc: ContentDocument
}

function imageNodeFor(change: ImageChange, existing: unknown): Record<string, unknown> {
  const previous =
    typeof existing === 'object' && existing !== null && !Array.isArray(existing)
      ? (existing as Record<string, unknown>)
      : {}

  const node: Record<string, unknown> = {
    ...previous,
    _type: 'image',
    src: change.filename,
    alt: change.alt,
  }

  if (change.width > 0 && change.height > 0) {
    node.width = change.width
    node.height = change.height
  }

  return node
}

/**
 * Turns a session's changeset into the file writes for one commit.
 *
 * Every edit touching the same YAML file is applied to a single parsed
 * document, so a page with three edited fields produces one blob, not three.
 */
export function buildFileChanges(
  changes: readonly Change[],
  ctx: ApplyContext,
): { files: FileChange[]; summary: string } {
  const { store } = ctx
  const documents = new Map<string, PendingDocument>()
  const binaries: FileChange[] = []
  const deletions: FileChange[] = []
  const touched = new Set<string>()

  const loadDocument = (path: string): ContentDocument => {
    const pending = documents.get(path)
    if (pending) return pending.doc

    const source = store.readSourceAt(path)
    const doc = source === null ? createContentDocument({}) : parseContentDocument(source, path)
    documents.set(path, { path, doc })
    return doc
  }

  for (const change of changes) {
    switch (change.kind) {
      case 'field': {
        const path = store.writePathFor(change.scope, change.locale)
        setDocumentValue(loadDocument(path), parseFieldPath(change.field), change.after)
        touched.add(describeScope(change.scope))
        break
      }

      case 'image': {
        const path = store.writePathFor(change.scope, change.locale)
        const doc = loadDocument(path)
        const segments = parseFieldPath(change.field)

        setDocumentValue(doc, segments, imageNodeFor(change, getPlainValue(doc, segments)))

        // The image and the YAML that references it land in the same commit.
        if (change.data !== '' && change.path !== '') {
          binaries.push({
            path: store.toRepoPath(store.publicPath(change.path)),
            content: change.data,
            encoding: 'base64',
          })
        }

        touched.add(describeScope(change.scope))
        break
      }

      case 'item-create': {
        const collection = store.collection(change.collection)
        const path = store.collectionItemPath(change.collection, change.slug, change.locale)

        if (store.readSourceAt(path) !== null) {
          throw new CopyInkError(
            'DUPLICATE_SLUG',
            `An item named "${change.slug}" already exists in "${change.collection}".`,
            { collection: change.collection, slug: change.slug },
          )
        }

        documents.set(path, { path, doc: createContentDocument({ ...change.values }) })
        touched.add(collection.label)
        break
      }

      case 'item-delete': {
        const collection = store.collection(change.collection)
        const path = store.collectionItemPath(change.collection, change.slug, change.locale)

        documents.delete(path)
        deletions.push({ path: store.toRepoPath(path), delete: true })

        // Orphaned images for a deleted item go with it.
        const mirror = store.collectionMirrorFor(change.collection, change.slug, change.locale)
        for (const file of store.listMirrorFiles(mirror)) {
          deletions.push({ path: store.toRepoPath(store.publicPath(file)), delete: true })
        }

        touched.add(collection.label)
        break
      }

      case 'item-draft': {
        const collection = store.collection(change.collection)
        const path = store.collectionItemPath(change.collection, change.slug, change.locale)
        const doc = loadDocument(path)

        // Absence is the normal state, so unpublishing sets the flag and
        // publishing removes it rather than writing `_draft: false`.
        if (change.draft) setDocumentValue(doc, ['_draft'], true)
        else deleteDocumentValue(doc, ['_draft'])

        touched.add(collection.label)
        break
      }

      case 'item-reorder': {
        const collection = store.collection(change.collection)

        change.order.forEach((slug, index) => {
          const path = store.collectionItemPath(change.collection, slug, change.locale)
          if (store.readSourceAt(path) === null && !documents.has(path)) return
          setDocumentValue(loadDocument(path), ['_order'], index)
        })

        touched.add(collection.label)
        break
      }
    }
  }

  const files: FileChange[] = [
    ...[...documents.values()].map(
      (pending): FileChange => ({
        path: store.toRepoPath(pending.path),
        content: serialiseDocument(pending.doc),
        encoding: 'utf-8',
      }),
    ),
    ...binaries,
    ...deletions,
  ]

  return { files, summary: summarise([...touched]) }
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

/**
 * Attribution lives in the message body because the commit itself is made by
 * the App installation, not by the client's own GitHub account.
 */
export function buildCommitMessage(input: CommitMessageInput): string {
  const name = input.user.name ?? input.user.login
  const email = input.user.email ?? `${input.user.login}@users.noreply.github.com`

  return [
    `content: ${input.summary}`,
    '',
    `Edited by ${name} <${email}> via copy-ink`,
    `Co-authored-by: ${name} <${email}>`,
    '',
  ].join('\n')
}

/** Removes a field and, when it was the last reference, its image file. */
export function buildFieldDeletion(
  scope: string,
  locale: string,
  field: string,
  ctx: ApplyContext,
): FileChange[] {
  const path = ctx.store.writePathFor(scope, locale)
  const source = ctx.store.readSourceAt(path)
  if (source === null) return []

  const doc = parseContentDocument(source, path)
  if (!deleteDocumentValue(doc, parseFieldPath(field))) return []

  return [
    {
      path: ctx.store.toRepoPath(path),
      content: serialiseDocument(doc),
      encoding: 'utf-8',
    },
  ]
}
