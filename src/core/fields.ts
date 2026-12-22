import type { FieldSchema, ListField, SelectOption } from '../config/index.js'
import { isImageNode, type ImageNode } from './images.js'

/**
 * What a field may hold, in the only shape both sides of a publish agree on:
 * plain JSON. Everything here is pure and free of `node:` imports, because the
 * browser and the server must reach the same verdict about the same value.
 */
export type FieldValue =
  | string
  | number
  | boolean
  | null
  | readonly FieldValue[]
  | { readonly [key: string]: FieldValue }

export type ValueRecord = Readonly<Record<string, FieldValue>>

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/** Keys content may never set by name: `_draft` and friends, and prototype keys. */
export function isReservedKey(key: string): boolean {
  return key.startsWith('_') || FORBIDDEN_KEYS.has(key)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isBlank(value: unknown): boolean {
  return value === undefined || value === null || value === ''
}

/** `hero.ctaLabel` -> `Hero cta label`, unless the developer named it. */
export function labelFor(key: string, schema?: { readonly label?: string } | null): string {
  if (schema?.label) return schema.label

  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[._-]+/g, ' ')
    .trim()
    .toLowerCase()

  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** A select's options. With a locale, each carries just the label for that one. */
export function optionsOf(schema: FieldSchema | null | undefined, locale?: string): SelectOption[] {
  if (schema?.type !== 'select') return []

  return schema.options.map((option) => {
    if (typeof option === 'string') return { label: option, value: option }
    if (locale === undefined) return option

    const { value, label, labels } = option
    return { value, label: (labels && Object.hasOwn(labels, locale) && labels[locale]) || label }
  })
}

/** The schema as somebody editing one language should see it. */
export function localiseSchema<Schema extends FieldSchema>(schema: Schema, locale: string): Schema {
  if (schema.type === 'select') return { ...schema, options: optionsOf(schema, locale) }
  if (schema.type !== 'list') return schema

  return {
    ...schema,
    of: 'fields' in schema.of
      ? { fields: localiseFields(schema.of.fields, locale) }
      : localiseSchema(schema.of, locale),
  }
}

export function localiseFields(
  fields: Readonly<Record<string, FieldSchema>>,
  locale: string,
): Record<string, FieldSchema> {
  return Object.fromEntries(Object.entries(fields).map(([key, schema]) => [key, localiseSchema(schema, locale)]))
}

/** The schema of a list's items: one value each, or a group of named fields. */
export function itemSchemaOf(
  schema: ListField,
): { readonly kind: 'value'; readonly schema: FieldSchema } | {
  readonly kind: 'group'
  readonly fields: Readonly<Record<string, FieldSchema>>
} {
  return 'fields' in schema.of
    ? { kind: 'group', fields: schema.of.fields }
    : { kind: 'value', schema: schema.of }
}

function inferGroup(items: ReadonlyArray<Record<string, unknown>>): Record<string, FieldSchema> | null {
  const fields: Record<string, FieldSchema> = {}

  for (const key of new Set(items.flatMap((item) => Object.keys(item)))) {
    if (isReservedKey(key)) return null

    const values = items.map((item) => item[key]).filter((value) => !isBlank(value))
    const schemas = values.map((value) => inferSchema(value))
    if (schemas.some((schema) => schema === null)) return null

    const first = schemas[0] ?? { type: 'text' as const }
    if (schemas.some((schema) => schema!.type !== first.type)) return null

    if (first.type === 'list') {
      const merged = inferSchema(values.flat())
      if (!merged) return null
      fields[key] = merged
    } else {
      fields[key] =
        schemas.find((schema) => schema?.type === 'text' && schema.multiline) ?? first
    }
  }

  return fields
}

/**
 * The schema an undeclared value implies. Null when there is no honest answer —
 * a namespace, a typed node copy-ink does not know, a list of mixed things —
 * which the editor reads as "leave this to the developer".
 */
export function inferSchema(value: unknown): FieldSchema | null {
  if (typeof value === 'string') {
    return value.includes('\n') ? { type: 'text', multiline: true } : { type: 'text' }
  }
  if (typeof value === 'number') return { type: 'number' }
  if (typeof value === 'boolean') return { type: 'boolean' }
  if (isImageNode(value)) return { type: 'image' }
  if (!Array.isArray(value)) return null

  const items = value.filter((item) => !isBlank(item))
  if (items.length === 0) return { type: 'list', of: { type: 'text' } }

  if (items.every((item) => isRecord(item) && !('_type' in item))) {
    const fields = inferGroup(items as Record<string, unknown>[])
    return fields && Object.keys(fields).length > 0 ? { type: 'list', of: { fields } } : null
  }

  const schemas = items.map((item) => inferSchema(item))
  const first = schemas[0]
  if (!first || first.type === 'list') return null
  if (schemas.some((schema) => schema?.type !== first.type)) return null

  const multiline = schemas.find((schema) => schema?.type === 'text' && schema.multiline)
  return { type: 'list', of: (multiline ?? first) as Exclude<FieldSchema, ListField> }
}

/** What a new, untouched field of this type starts as. */
export function emptyValue(schema: FieldSchema): FieldValue {
  switch (schema.type) {
    case 'boolean':
      return false
    case 'number':
    case 'image':
      return null
    case 'select':
      return schema.multiple ? [] : ''
    case 'list':
      return []
    default:
      return ''
  }
}

/**
 * Turns form input into the type the schema stores: `"12"` in a number field is
 * 12. Input that cannot be converted comes back unchanged, so `validateValue`
 * gets to say what is wrong with what was actually typed.
 */
export function coerceValue(schema: FieldSchema, input: unknown): FieldValue {
  if (input === undefined || input === null) {
    return schema.type === 'list' || (schema.type === 'select' && schema.multiple) ? [] : null
  }

  switch (schema.type) {
    case 'number': {
      if (typeof input !== 'string') return input as FieldValue
      const trimmed = input.trim()
      if (trimmed === '') return null
      const parsed = Number(trimmed)
      return Number.isFinite(parsed) ? parsed : input
    }

    case 'boolean':
      if (input === 'true') return true
      if (input === 'false' || input === '') return false
      return input as FieldValue

    case 'select':
      if (schema.multiple) {
        return typeof input === 'string' ? (input === '' ? [] : [input]) : (input as FieldValue)
      }
      return typeof input === 'number' || typeof input === 'boolean' ? String(input) : (input as FieldValue)

    case 'text':
    case 'richtext':
      return typeof input === 'number' || typeof input === 'boolean' ? String(input) : (input as FieldValue)

    case 'date':
      return typeof input === 'string' ? input.trim() : (input as FieldValue)

    case 'list': {
      if (!Array.isArray(input)) return input as FieldValue
      const item = itemSchemaOf(schema)

      return input.map((entry): FieldValue => {
        if (item.kind === 'value') return coerceValue(item.schema, entry)
        if (!isRecord(entry)) return entry as FieldValue

        return Object.fromEntries(
          Object.entries(entry).map(([key, value]) => {
            const field = Object.hasOwn(item.fields, key) ? item.fields[key] : undefined
            return [key, field ? coerceValue(field, value) : (value as FieldValue)]
          }),
        )
      })
    }

    default:
      return input as FieldValue
  }
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/

function isDate(value: string): boolean {
  const match = ISO_DATE.exec(value)
  if (!match || Number.isNaN(Date.parse(value))) return false

  // `Date.parse` rolls the 31st of February over rather than refusing it.
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function validateImage(value: unknown): string | null {
  if (!isImageNode(value) || value.src.trim() === '') return 'Choose an image.'

  const node = value as ImageNode
  if (node.alt !== undefined && node.alt !== null && typeof node.alt !== 'string') {
    return 'The image description has to be text.'
  }

  for (const size of [node.width, node.height]) {
    if (size !== undefined && size !== null && (typeof size !== 'number' || !(size > 0))) {
      return 'That image has no usable size.'
    }
  }

  // Anything else on the node belongs to the developer, and is at most a scalar.
  return Object.values(node).some((entry) => typeof entry === 'object' && entry !== null)
    ? 'Choose an image.'
    : null
}

function validateList(schema: ListField, value: unknown): string | null {
  if (!Array.isArray(value)) return 'This has to be a list.'

  if (schema.required && value.length === 0) return 'Add at least one entry.'
  if (schema.min !== undefined && value.length < schema.min) {
    return `Add at least ${schema.min} ${schema.min === 1 ? 'entry' : 'entries'}.`
  }
  if (schema.max !== undefined && value.length > schema.max) {
    return `There can be at most ${schema.max} ${schema.max === 1 ? 'entry' : 'entries'}.`
  }

  const item = itemSchemaOf(schema)

  for (const [index, entry] of value.entries()) {
    const where = `Entry ${index + 1}`

    if (item.kind === 'value') {
      if (isBlank(entry)) return `${where} is empty.`
      const problem = validateValue(item.schema, entry)
      if (problem) return `${where}: ${problem}`
      continue
    }

    if (!isRecord(entry)) return `${where} is not complete.`

    const unknown = Object.keys(entry).find((key) => !Object.hasOwn(item.fields, key))
    if (unknown !== undefined) return `${where} has an unexpected field "${unknown}".`

    for (const [key, field] of Object.entries(item.fields)) {
      const problem = validateValue(field, entry[key])
      if (problem) return `${where}, ${labelFor(key, field)}: ${problem}`
    }
  }

  return null
}

/**
 * Null when the value may be stored, otherwise a sentence a client can act on.
 * A blank value is fine unless the field is required.
 */
export function validateValue(schema: FieldSchema, value: unknown): string | null {
  if (schema.type === 'list') return validateList(schema, value ?? [])

  if (isBlank(value) || (typeof value === 'string' && value.trim() === '')) {
    return schema.required ? 'This cannot be empty.' : null
  }

  switch (schema.type) {
    case 'text':
      if (typeof value !== 'string') return 'This has to be text.'
      if (schema.maxLength !== undefined && value.length > schema.maxLength) {
        return `Use at most ${schema.maxLength} characters (now ${value.length}).`
      }
      return null

    case 'richtext':
      return typeof value === 'string' ? null : 'This has to be text.'

    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'Enter a number.'
      if (schema.min !== undefined && value < schema.min) return `Enter ${schema.min} or more.`
      if (schema.max !== undefined && value > schema.max) return `Enter ${schema.max} or less.`
      return null

    case 'boolean':
      return typeof value === 'boolean' ? null : 'Choose yes or no.'

    case 'date':
      return typeof value === 'string' && isDate(value) ? null : 'Enter a valid date.'

    case 'image':
      return validateImage(value)

    case 'select': {
      const known = new Set(optionsOf(schema).map((option) => option.value))

      if (schema.multiple) {
        if (!Array.isArray(value)) return 'Choose from the list.'
        if (schema.required && value.length === 0) return 'Choose at least one.'
        return value.every((entry) => typeof entry === 'string' && known.has(entry))
          ? null
          : 'Choose from the list.'
      }

      return typeof value === 'string' && known.has(value) ? null : 'Choose from the list.'
    }
  }
}

/** Structural equality. A field that is absent, null or `''` is simply empty. */
export function valuesEqual(a: unknown, b: unknown): boolean {
  if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b)
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((entry, index) => valuesEqual(entry, b[index]))
    )
  }

  if (isRecord(a) && isRecord(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    return [...keys].every((key) => valuesEqual(a[key], b[key]))
  }

  return a === b
}

/**
 * One line of plain text standing in for a value, for diffs and tables. With
 * the schema, an option goes by its label, also deep inside a list.
 */
export function previewValue(value: unknown, schema?: FieldSchema | null): string {
  if (isBlank(value)) return ''
  if (schema?.type === 'select' && !Array.isArray(value)) {
    return optionsOf(schema).find((option) => option.value === String(value))?.label ?? String(value)
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (isImageNode(value)) return value.alt || value.src

  if (Array.isArray(value)) {
    const parts = schema?.type === 'list'
      ? value.map((entry) => entryParts(entry, schema)[0] ?? '')
      : value.map((entry) => previewValue(entry, schema))
    return parts.filter(Boolean).join(', ')
  }
  if (isRecord(value)) {
    // The first thing with something to say names the entry; a second only adds noise.
    return Object.values(value).map((entry) => previewValue(entry)).find((entry) => entry !== '') ?? ''
  }

  return String(value).replace(/\s+/g, ' ').trim()
}

/** What each part of a list's entry says, in the order the config declares them. */
export function entryParts(entry: unknown, schema: FieldSchema | null | undefined): string[] {
  const item = schema?.type === 'list' ? itemSchemaOf(schema) : null
  if (item?.kind === 'value') return [previewValue(entry, item.schema)].filter(Boolean)
  // Entries of a multi-select, or a list nobody declared.
  if (!isRecord(entry) || isImageNode(entry)) return [previewValue(entry, item ? null : schema)].filter(Boolean)

  const fields = item?.fields ?? {}
  const names = new Set([...Object.keys(fields), ...Object.keys(entry)])
  return [...names].map((name) => previewValue(entry[name], fields[name])).filter(Boolean)
}

/**
 * Whether a `_locked` list covers a path. It covers both directions: locking
 * `legal` locks `legal.notice`, and a locked `legal.notice` must not be
 * replaceable by writing over `legal` as a whole.
 */
export function isLockedBy(locked: unknown, field: string): boolean {
  if (!Array.isArray(locked)) return false

  return locked.some(
    (entry) =>
      typeof entry === 'string' &&
      (entry === field || field.startsWith(`${entry}.`) || entry.startsWith(`${field}.`)),
  )
}

/**
 * Reads a dot path through mappings only, own keys only — a path must never
 * resolve to something inherited from `Object.prototype`.
 */
export function readPath(data: unknown, segments: readonly string[]): unknown {
  let current = data

  for (const segment of segments) {
    if (!isRecord(current) || !Object.hasOwn(current, segment)) return undefined
    current = current[segment]
  }

  return current
}

/** Every editable path in a content tree, in file order: typed nodes and lists are leaves. */
export function leafPaths(data: unknown, prefix = ''): string[] {
  if (!isRecord(data)) return []

  return Object.entries(data).flatMap(([key, value]) => {
    if (isReservedKey(key)) return []
    const path = prefix === '' ? key : `${prefix}.${key}`
    return isRecord(value) && !('_type' in value) ? leafPaths(value, path) : [path]
  })
}
