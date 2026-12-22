import { Document, Scalar, isAlias, isCollection, isNode, isScalar, parseDocument } from 'yaml'
import { CopyInkError } from './errors.js'
import type { ContentData } from './path-expr.js'

export type ContentDocument = Document.Parsed | Document

/**
 * Parses with the Document API rather than a plain `parse` so a dev's
 * explanatory comments survive the client's first save. `merge` resolves
 * `<<: *defaults`, which a dev who uses anchors expects to work.
 */
export function parseContentDocument(source: string, file?: string): ContentDocument {
  const doc = parseDocument(source, { keepSourceTokens: false, merge: true })

  if (doc.errors.length > 0) {
    const first = doc.errors[0]!
    throw new CopyInkError('YAML_INVALID', `${file ?? 'YAML'}: ${first.message}`, {
      file,
      errors: doc.errors.map((e) => e.message),
    })
  }

  return doc
}

export function documentToData(doc: ContentDocument): ContentData {
  const data = doc.toJS({ maxAliasCount: 100 }) as unknown
  if (data === null || data === undefined) return {}
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw new CopyInkError('YAML_INVALID', 'A content file must be a mapping at the top level.')
  }
  return data as ContentData
}

export function parseContent(source: string, file?: string): ContentData {
  return documentToData(parseContentDocument(source, file))
}

/**
 * Multi-line strings round-trip far more readably as block literals, which
 * matters for richtext bodies a client edits repeatedly.
 */
function toNode(value: unknown): unknown {
  if (typeof value === 'string' && value.includes('\n')) {
    const scalar = new Scalar(value)
    scalar.type = Scalar.BLOCK_LITERAL
    return scalar
  }
  return value
}

export function getDocumentValue(doc: ContentDocument, segments: readonly string[]): unknown {
  if (segments.length === 0) return documentToData(doc)
  return doc.getIn(segments as unknown[])
}

/**
 * Reads a path as plain JavaScript.
 *
 * `getIn` hands back live YAML nodes, which look like objects but expose the
 * parser's internals rather than the mapping's entries — spreading one loses
 * the data and writes the internals back to the file.
 */
export function getPlainValue(doc: ContentDocument, segments: readonly string[]): unknown {
  const value = getDocumentValue(doc, segments)
  return isNode(value) ? value.toJS(doc as Document) : value
}

export function hasDocumentValue(doc: ContentDocument, segments: readonly string[]): boolean {
  if (segments.length === 0) return true
  return doc.hasIn(segments as unknown[])
}

/**
 * Makes every step above a path a mapping that can take a key.
 *
 * `hero:` with nothing under it is an empty namespace, so it becomes one. An
 * alias is replaced by its own copy of what it points at — editing this page's
 * hero must not edit the one it was borrowed from. Real content in the way is
 * an error, because writing over it would lose it.
 */
function openParents(doc: ContentDocument, segments: readonly string[]): void {
  for (let depth = 1; depth < segments.length; depth += 1) {
    const path = segments.slice(0, depth)
    const node = doc.getIn(path, true)
    if (node === undefined) return
    if (isCollection(node)) continue

    if (isAlias(node)) {
      const copy = doc.createNode(node.toJS(doc as Document))
      doc.setIn(path, copy)
      if (isCollection(copy)) continue
    } else if (node === null || (isScalar(node) && node.value === null)) {
      const map = doc.createNode({})
      if (isScalar(node)) {
        map.commentBefore = node.commentBefore ?? null
        map.comment = node.comment ?? null
      }
      doc.setIn(path, map)
      continue
    }

    throw new CopyInkError(
      'INVALID_FIELD_PATH',
      `Cannot write "${segments.join('.')}": "${path.join('.')}" already holds a value.`,
      { field: segments.join('.') },
    )
  }
}

/** Sets a dot path, creating intermediate mappings as needed. */
export function setDocumentValue(
  doc: ContentDocument,
  segments: readonly string[],
  value: unknown,
): void {
  if (segments.length === 0) {
    throw new CopyInkError('INVALID_FIELD_PATH', 'Cannot replace a whole document by path.')
  }

  openParents(doc, segments)

  const next = toNode(value)
  const previous = doc.getIn(segments as unknown[], true)

  // A replaced node takes its comments with it, so they are handed over.
  if (isScalar(next) && isScalar(previous)) {
    next.comment = previous.comment
    next.commentBefore = previous.commentBefore
  }

  doc.setIn(segments as unknown[], next)
}

export function deleteDocumentValue(doc: ContentDocument, segments: readonly string[]): boolean {
  if (segments.length === 0) return false
  return doc.deleteIn(segments as unknown[])
}

/** Leaves each string in the quotes it was written with, so a diff shows the edit alone. */
export function serialiseDocument(doc: ContentDocument): string {
  const text = doc.toString({ lineWidth: 0 })
  return text.endsWith('\n') ? text : `${text}\n`
}

/** Builds a fresh document, used when the editor creates a collection item. */
export function createContentDocument(data: ContentData): ContentDocument {
  const doc = new Document({})
  for (const [key, value] of Object.entries(data)) {
    doc.setIn([key], toNode(value))
  }
  return doc
}
