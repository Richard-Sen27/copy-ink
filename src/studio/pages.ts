import { labelFor } from '../core/fields.js'
import type { PageField, PageView } from './model.js'
import { fold } from './search.js'

export interface PageNode {
  /** Path of the page, or of the folder standing in for one. */
  readonly scope: string
  readonly label: string
  /** Null for a level of the address that has no texts of its own. */
  readonly page: PageView | null
  readonly children: readonly PageNode[]
}

const SITE_WIDE = '_global'

/** Pages as the site nests them, with site-wide content and the home page on top. */
export function pageTree(pages: readonly PageView[]): readonly PageNode[] {
  interface Draft {
    scope: string
    page: PageView | null
    children: Draft[]
  }
  const nodes = new Map<string, Draft>()
  const roots: Draft[] = []

  const nodeAt = (scope: string): Draft => {
    const existing = nodes.get(scope)
    if (existing) return existing
    const node: Draft = { scope, page: null, children: [] }
    nodes.set(scope, node)

    const slash = scope.lastIndexOf('/')
    if (slash === -1) roots.push(node)
    else nodeAt(scope.slice(0, slash)).children.push(node)
    return node
  }

  for (const page of pages) nodeAt(page.scope).page = page

  const rank = (scope: string): number => (scope === '' ? 0 : scope === SITE_WIDE ? 1 : 2)
  const finish = (drafts: Draft[]): PageNode[] =>
    drafts
      .map((draft) => ({
        scope: draft.scope,
        label: draft.page?.label ?? labelFor(draft.scope.split('/').at(-1)!),
        page: draft.page,
        children: finish(draft.children),
      }))
      .sort((a, b) => rank(a.scope) - rank(b.scope) || a.label.localeCompare(b.label))

  return finish(roots)
}

/** Keeps matches, and whatever leads to them. */
export function filterTree(nodes: readonly PageNode[], query: string): readonly PageNode[] {
  const needle = fold(query.trim())
  if (needle === '') return nodes

  return nodes.flatMap((node) => {
    if (fold(node.label).includes(needle) || fold(node.scope).includes(needle)) return [node]
    const children = filterTree(node.children, query)
    return children.length > 0 ? [{ ...node, children }] : []
  })
}

export function ancestorsOf(scope: string): string[] {
  const parts = scope.split('/')
  return parts.slice(1).map((_, index) => parts.slice(0, index + 1).join('/'))
}

export interface FieldGroup {
  readonly id: string
  /** Null for the fields that belong to the section itself. */
  readonly label: string | null
  readonly fields: readonly PageField[]
}

export interface FieldSection {
  readonly id: string
  readonly label: string
  readonly groups: readonly FieldGroup[]
}

const GENERAL = ''

/** `point1` was numbered by a developer; a person writes "Point 1". */
const humanise = (key: string): string => labelFor(key.replace(/([a-z])(\d)/gi, '$1 $2'))

/** Inside its section a field needs only its own name: "Title", not "Hero title". */
export function shortLabel(field: PageField): string {
  if (field.label !== labelFor(field.field)) return field.label
  return humanise(field.field.split('.').at(-1)!)
}

/**
 * Sections follow the page, since the content was written in reading order.
 * What search engines show is not on the page at all, so it goes last.
 */
export function sectionsOf(fields: readonly PageField[]): readonly FieldSection[] {
  const sections = new Map<string, Map<string, PageField[]>>()

  for (const field of fields) {
    const parts = field.field.split('.')
    const section = parts.length === 1 ? GENERAL : parts[0]!
    const group = parts.slice(1, -1).join('.')

    const groups = sections.get(section) ?? new Map<string, PageField[]>()
    sections.set(section, groups)
    const list = groups.get(group)
    if (list) list.push(field)
    else groups.set(group, [field])
  }

  return [...sections]
    .map(([id, groups]) => ({
      id: id === GENERAL ? 'general' : `section-${id}`,
      label: id === GENERAL ? 'General' : id === 'meta' ? 'Search engines and sharing' : humanise(id),
      groups: [...groups].map(([group, list]) => ({
        id: group,
        label: group === '' ? null : group.split('.').map(humanise).join(' · '),
        fields: list,
      })),
    }))
    .sort((a, b) => Number(a.id === 'section-meta') - Number(b.id === 'section-meta'))
}
