import { CopyInkError } from './errors.js'

export interface TypedNode {
  readonly _type: string
  readonly [key: string]: unknown
}

export type ContentData = Record<string, unknown>

/**
 * A mapping is a typed node if — and only if — it carries a `_type` key. The
 * rule is structural rather than positional, so it composes with dot paths at
 * any depth without special-casing.
 */
export function isTypedNode(value: unknown): value is TypedNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as Record<string, unknown>)._type === 'string'
  )
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Splits `hero.subtitle` into `['hero', 'subtitle']`, rejecting the shapes that
 * would otherwise resolve to something surprising.
 */
export function parseFieldPath(field: string): string[] {
  if (typeof field !== 'string' || field.trim() === '') {
    throw new CopyInkError('INVALID_FIELD_PATH', 'A `field` path may not be empty.')
  }

  const segments = field.split('.')
  for (const segment of segments) {
    if (segment === '') {
      throw new CopyInkError(
        'INVALID_FIELD_PATH',
        `Field path "${field}" has an empty segment.`,
        { field },
      )
    }
  }

  return segments
}

/**
 * Resolves a dot path against parsed content. Stops at a typed node so
 * `aboutImg.alt` reads through it but `aboutImg` returns the node itself.
 */
export function getAtPath(data: unknown, segments: readonly string[]): unknown {
  let current: unknown = data

  for (const segment of segments) {
    // Own keys only: `constructor` is on every object and in no content file.
    if (!isPlainObject(current) || !Object.hasOwn(current, segment)) return undefined
    current = current[segment]
  }

  return current
}

/**
 * True when a field has no value to render. `heroTitle:` with nothing after it
 * parses to null, and an unfinished line in a content file is a gap to fill,
 * not a reason to take the page down.
 */
export function isMissingValue(value: unknown): value is undefined | null {
  return value === undefined || value === null
}

/** Every leaf path in a content tree, with typed nodes treated as leaves. */
export function collectFieldPaths(data: unknown, prefix: readonly string[] = []): string[] {
  if (!isPlainObject(data)) return []
  if (isTypedNode(data) && prefix.length > 0) return [prefix.join('.')]

  const out: string[] = []
  for (const [key, value] of Object.entries(data)) {
    if (key.startsWith('_')) continue
    const path = [...prefix, key]
    if (isPlainObject(value) && !isTypedNode(value)) {
      out.push(...collectFieldPaths(value, path))
    } else {
      out.push(path.join('.'))
    }
  }
  return out
}

/**
 * Coerces a resolved value to the string `<Copy>` renders. Typed nodes and
 * arrays have no plain-text form and are reported rather than stringified.
 */
export function toText(value: unknown, field: string): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value instanceof Date) return value.toISOString().slice(0, 10)

  if (isTypedNode(value)) {
    throw new CopyInkError(
      'INVALID_FIELD_PATH',
      `Field "${field}" is a ${value._type} node, not text.`,
      { field, type: value._type },
    )
  }

  throw new CopyInkError(
    'INVALID_FIELD_PATH',
    `Field "${field}" holds a ${Array.isArray(value) ? 'list' : 'mapping'}, not text.`,
    { field },
  )
}
