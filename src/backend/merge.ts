import { Document, Scalar, isMap, isScalar, isSeq, visit, type Node, type YAMLMap, type YAMLSeq } from 'yaml'
import { isRecord, valuesEqual, type FieldValue } from '../core/fields.js'
import { setDocumentValue, type ContentDocument } from '../core/yaml.js'

/** Multi-line text reads far better as a block literal than as escaped `\n`. */
function asBlock(scalar: Scalar): void {
  if (typeof scalar.value === 'string' && scalar.value.includes('\n')) {
    scalar.type = Scalar.BLOCK_LITERAL
  }
}

function createNode(doc: ContentDocument, value: FieldValue): Node {
  const node = (doc as Document).createNode(value, { aliasDuplicateObjects: false }) as Node
  visit(node, { Scalar: (_key, scalar) => asBlock(scalar) })
  return node
}

function mergeMap(doc: ContentDocument, map: YAMLMap, value: Record<string, unknown>): void {
  const stale = map.items
    .map((pair) => String(isScalar(pair.key) ? pair.key.value : pair.key))
    .filter((key) => !Object.hasOwn(value, key))
  for (const key of stale) map.delete(key)

  for (const [key, entry] of Object.entries(value)) {
    map.set(key, mergeNode(doc, map.get(key, true) as Node | undefined, entry as FieldValue))
  }
}

/**
 * Entries are matched by content first, then by position, so moving, adding or
 * removing one keeps the comments on all the others.
 */
function mergeSeq(doc: ContentDocument, seq: YAMLSeq, value: readonly FieldValue[]): void {
  const pool = seq.items.map((node) => ({ node: node as Node, used: false }))
  const plain = pool.map(({ node }) => node.toJS(doc as Document) as unknown)

  const claimed = value.map((entry) => {
    const index = pool.findIndex(({ used }, at) => !used && valuesEqual(plain[at], entry))
    if (index === -1) return null
    pool[index]!.used = true
    return pool[index]!.node
  })

  seq.items = value.map((entry, index) => {
    const same = claimed[index]
    if (same) return same

    const previous = pool[index]
    if (!previous || previous.used) return createNode(doc, entry)
    previous.used = true
    return mergeNode(doc, previous.node, entry)
  })
}

function mergeNode(doc: ContentDocument, existing: Node | undefined | null, value: FieldValue): Node {
  if (isScalar(existing) && !isRecord(value) && !Array.isArray(value)) {
    existing.value = value
    asBlock(existing)
    return existing
  }

  if (isMap(existing) && isRecord(value)) {
    mergeMap(doc, existing, value)
    return existing
  }

  if (isSeq(existing) && Array.isArray(value)) {
    mergeSeq(doc, existing, value)
    return existing
  }

  return createNode(doc, value)
}

/**
 * Writes a value of any shape at a dot path, changing as little of the file as
 * possible: a developer's comments sit on nodes, so nodes are kept.
 */
export function writeValue(
  doc: ContentDocument,
  segments: readonly string[],
  value: FieldValue,
): void {
  const existing = doc.getIn(segments as unknown[], true) as Node | undefined
  const merged = mergeNode(doc, existing, value)
  if (merged !== existing) setDocumentValue(doc, segments, merged)
}
