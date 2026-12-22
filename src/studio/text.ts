import type { FieldSchema } from '../config/index.js'
import { entryParts, isRecord, optionsOf, previewValue, type FieldValue } from '../core/fields.js'
import { isImageNode } from '../core/images.js'

export { languageName } from '../editor/session/describe.js'

/** Markdown without its marks. Close enough to search in and to show one line of. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/(^|[^\p{L}\p{N}])[*_](?=\S)|(?<=\S)[*_](?=[^\p{L}\p{N}]|$)/gu, '$1')
}

/** Every word a client could be looking for in a value, on one line. */
export function searchText(value: FieldValue, schema: FieldSchema | null): string {
  if (value === null || typeof value === 'boolean') return ''

  if (schema?.type === 'select') {
    const chosen = Array.isArray(value) ? value : [value]
    return optionsOf(schema)
      .filter((option) => chosen.includes(option.value))
      .map((option) => option.label)
      .join(', ')
  }

  if (isImageNode(value)) return typeof value.alt === 'string' ? value.alt : ''
  if (Array.isArray(value)) return value.map((entry) => (schema?.type === 'list' ? entryParts(entry, schema).join(' · ') : searchText(entry, null))).filter(Boolean).join(' · ')
  if (isRecord(value)) {
    return Object.values(value as Record<string, FieldValue>)
      .map((entry) => searchText(entry, null))
      .filter(Boolean)
      .join(' · ')
  }

  const text = String(value)
  return (schema?.type === 'richtext' ? stripMarkdown(text) : text).replace(/\s+/g, ' ').trim()
}

/** A date as the client's own browser writes dates; anything else unchanged. */
export function formatDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return value
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

/** What a table cell says about a value. */
export function cellText(value: FieldValue | undefined, schema: FieldSchema): string {
  if (value === undefined || value === null || value === '') return ''
  if (schema.type === 'date') return formatDate(String(value))
  if (schema.type === 'select') return searchText(value, schema)
  if (schema.type === 'richtext') return searchText(value, schema).slice(0, 200)
  return previewValue(value, schema)
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`
}
