import type { FieldSchema } from '../config/index.js'
import { labelFor } from '../core/fields.js'
import type { Route } from './route.js'
import type { StudioView } from './model.js'
import { searchText } from './text.js'

/** One thing that can be found: a page, an item, or a single field of either. */
export interface SearchEntry {
  readonly placeId: string
  /** Where it is, e.g. "About us" or the title of a blog post. */
  readonly place: string
  /** What kind of place, e.g. "Page" or "Blog posts". */
  readonly kind: string
  /** Null for the place itself. */
  readonly label: string | null
  readonly text: string
  readonly route: Route
  readonly hidden: boolean
}

export interface SearchHit {
  readonly entry: SearchEntry
  readonly score: number
}

export interface SearchGroup {
  readonly placeId: string
  readonly place: string
  readonly kind: string
  readonly hidden: boolean
  /** The place itself, for its title. */
  readonly route: Route
  /** Matching fields, best first. Empty when only the title matched. */
  readonly hits: readonly SearchEntry[]
}

export interface SearchResult {
  readonly groups: readonly SearchGroup[]
  /** Places that matched, including those cut off by the limit. */
  readonly total: number
}

export function buildSearchEntries(view: StudioView): readonly SearchEntry[] {
  const entries: SearchEntry[] = []

  for (const page of view.pages) {
    const at = {
      placeId: `page:${page.scope}`,
      place: page.label,
      kind: page.href === null ? 'Whole site' : 'Page',
      hidden: false,
    }
    entries.push({ ...at, label: null, text: '', route: { view: 'page', scope: page.scope, field: null } })

    for (const field of page.fields) {
      const text = searchText(field.value, field.schema)
      entries.push({
        ...at,
        label: field.label,
        text,
        route: { view: 'page', scope: page.scope, field: field.field },
      })
    }
  }

  for (const collection of view.collections) {
    for (const row of collection.items) {
      if (row.deleted) continue
      const at = {
        placeId: `item:${collection.name}:${row.slug}`,
        place: row.title,
        kind: collection.label,
        hidden: row.status === 'hidden',
      }
      const item = { view: 'item', collection: collection.name, slug: row.slug } as const
      entries.push({ ...at, label: null, text: '', route: { ...item, field: null } })

      for (const [field, schema] of Object.entries(collection.fields) as [string, FieldSchema][]) {
        // The title is the name of the place already.
        if (field === collection.slugFrom) continue
        const text = searchText(row.values[field] ?? null, schema)
        // A picture described by the title alone would show up twice.
        if (text === '' || text === row.title) continue
        entries.push({ ...at, label: labelFor(field, schema), text, route: { ...item, field } })
      }
    }
  }

  return entries
}

/**
 * Lower case, without accents, and exactly as long as the input: a position in
 * the result has to be a position in the original, or highlights drift.
 */
export function fold(text: string): string {
  let folded = ''
  for (const unit of text) {
    const plain = unit.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    folded += plain.length === unit.length ? plain : unit
  }
  return folded
}

export function termsOf(query: string): string[] {
  return [...new Set(fold(query).split(/\s+/).filter(Boolean))]
}

function startsWord(text: string, term: string): boolean {
  const at = text.indexOf(term)
  return at === 0 || (at > 0 && /[^\p{L}\p{N}]/u.test(text[at - 1]!))
}

interface Folded {
  readonly place: string
  readonly label: string
  readonly text: string
}

const foldedEntries = new WeakMap<SearchEntry, Folded>()

function foldedOf(entry: SearchEntry): Folded {
  let folded = foldedEntries.get(entry)
  if (!folded) {
    folded = { place: fold(entry.place), label: fold(entry.label ?? ''), text: fold(entry.text) }
    foldedEntries.set(entry, folded)
  }
  return folded
}

/**
 * Every word has to be found somewhere: in the text, its label, or the name of
 * the place, so "about heading" finds the heading of the About page.
 */
function scoreOf(entry: SearchEntry, terms: readonly string[]): number {
  const { place, label, text } = foldedOf(entry)
  let score = 0
  let own = false

  for (const term of terms) {
    const inText = text.includes(term)
    const inLabel = label.includes(term)
    const inPlace = place.includes(term)
    if (!inText && !inLabel && !inPlace) return 0

    if (entry.label === null) {
      score += startsWord(place, term) ? 12 : 8
      own = true
      continue
    }
    if (inText) score += startsWord(text, term) ? 5 : 3
    if (inLabel) score += startsWord(label, term) ? 4 : 2
    own ||= inText || inLabel
  }

  // A field whose page matched is not a find of its own; the page is.
  return own ? score : 0
}

export function search(
  entries: readonly SearchEntry[],
  query: string,
  options: { readonly limit?: number; readonly perPlace?: number } = {},
): SearchResult {
  const terms = termsOf(query)
  if (terms.length === 0) return { groups: [], total: 0 }

  const { limit = 20, perPlace = 3 } = options
  const phrase = terms.join(' ')
  const places = new Map<string, { first: SearchEntry; best: number; hits: SearchHit[] }>()

  for (const entry of entries) {
    let score = scoreOf(entry, terms)
    if (score === 0) continue
    // The words together, as typed, beat the same words scattered about.
    if (terms.length > 1 && (entry.label === null ? foldedOf(entry).place : foldedOf(entry).text).includes(phrase)) {
      score += 6
    }

    const place = places.get(entry.placeId) ?? { first: entry, best: 0, hits: [] }
    place.best = Math.max(place.best, score)
    if (entry.label !== null) place.hits.push({ entry, score })
    places.set(entry.placeId, place)
  }

  const ranked = [...places.values()].sort((a, b) => b.best - a.best)

  return {
    total: ranked.length,
    groups: ranked.slice(0, limit).map(({ first, hits }) => ({
      placeId: first.placeId,
      place: first.place,
      kind: first.kind,
      hidden: first.hidden,
      route: first.route.view === 'overview' || first.route.view === 'collection' ? first.route : { ...first.route, field: null },
      hits: hits
        .sort((a, b) => b.score - a.score)
        .slice(0, perPlace)
        .map((hit) => hit.entry),
    })),
  }
}

export interface TextPart {
  readonly text: string
  readonly match: boolean
}

/** Splits text into matching and other parts, cut to a window around the first match. */
export function highlight(text: string, query: string, length = Infinity): readonly TextPart[] {
  const terms = termsOf(query)
  const folded = fold(text)
  const marks: [number, number][] = []

  for (const term of terms) {
    for (let at = folded.indexOf(term); at !== -1; at = folded.indexOf(term, at + term.length)) {
      marks.push([at, at + term.length])
    }
  }
  marks.sort((a, b) => a[0] - b[0] || b[1] - a[1])

  let start = 0
  let end = text.length
  if (text.length > length) {
    const first = marks[0]?.[0] ?? 0
    start = Math.max(0, Math.min(first - Math.floor(length / 3), text.length - length))
    end = Math.min(text.length, start + length)
    // Not in the middle of a word, unless the word goes on forever.
    if (start > 0) {
      const space = text.indexOf(' ', start)
      if (space !== -1 && space < first) start = space + 1
    }
  }

  const parts: TextPart[] = []
  const push = (from: number, to: number, match: boolean): void => {
    if (to > from) parts.push({ text: text.slice(from, to), match })
  }

  let at = start
  for (const [from, to] of marks) {
    if (to <= at || from >= end) continue
    push(at, Math.max(at, from), false)
    push(Math.max(at, from), Math.min(to, end), true)
    at = Math.min(to, end)
  }
  push(at, end, false)

  if (start > 0) parts.unshift({ text: '… ', match: false })
  if (end < text.length) parts.push({ text: ' …', match: false })
  return parts
}
