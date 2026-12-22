import { isPlainObject, isTypedNode, type ContentData } from '../core/path-expr.js'

/** Root keys that describe a file rather than hold copy, and so mostly stay put. */
const INHERITED_FLAGS = new Set(['_draft', '_order'])

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null
}

function layer(base: Record<string, unknown>, over: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base }

  for (const [key, value] of Object.entries(over)) {
    const below = base[key]

    if (isEmpty(value)) {
      if (isEmpty(below)) out[key] = value
      continue
    }

    const descend =
      isPlainObject(value) && isPlainObject(below) && !isTypedNode(value) && !isTypedNode(below)
    out[key] = descend ? layer(below, value) : value
  }

  return out
}

/** Keyed on the translation; parsed content is cached, so its layers are too. */
const layered = new WeakMap<ContentData, { base: ContentData; merged: ContentData }>()

/**
 * Lays a translation over the default locale's content, field by field.
 *
 * Namespaces merge; scalars, lists and typed nodes are each one value, so an
 * image is never half German. An explicit `''` is a translation — it says
 * "nothing here" — while a key with no value at all falls through.
 *
 * A translation inherits `_draft` and `_order` unless it sets its own: writing
 * one German sentence into a draft must not publish it, and must not drop it
 * out of the order the client arranged. Locks add up across both files.
 */
export function layerContent(base: ContentData, over: ContentData): ContentData {
  const known = layered.get(over)
  if (known?.base === base) return known.merged

  const merged = layer(base, over)

  for (const key of Object.keys(base)) {
    if (!key.startsWith('_') || INHERITED_FLAGS.has(key) || key in over) continue
    if (key !== '_locked') delete merged[key]
  }

  if (Array.isArray(base._locked) && Array.isArray(over._locked)) {
    merged._locked = [...new Set([...base._locked, ...over._locked])]
  }

  layered.set(over, { base, merged })
  return merged
}
