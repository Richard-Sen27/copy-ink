export interface Anchor {
  readonly element: HTMLElement
  readonly field: string
  readonly scope: string
  readonly locale: string
  readonly kind: 'text' | 'rich' | 'image' | 'list'
  /** Public-relative directory an uploaded image for this field belongs in. */
  readonly mirror: string
  readonly collection: string | null
  readonly slug: string | null
  readonly empty: boolean
  readonly locked: boolean
  /** The language whose text stands in for a missing translation. */
  readonly fallback: string | null
  /** The text was made from the value by the site, which only the server can do again. */
  readonly formatted: boolean
}

export const ANCHOR_SELECTOR = '[data-copy-field]'

const KINDS = new Set(['text', 'rich', 'image', 'list'])

/** Reads an editing anchor rendered by a server component. */
export function readAnchor(element: Element): Anchor | null {
  if (!(element instanceof HTMLElement)) return null

  const field = element.dataset.copyField
  const kind = element.dataset.copyKind

  if (!field || !kind || !KINDS.has(kind)) return null

  return {
    element,
    field,
    scope: element.dataset.copyScope ?? '',
    locale: element.dataset.copyLocale ?? '',
    kind: kind as Anchor['kind'],
    mirror: element.dataset.copyMirror ?? '',
    collection: element.dataset.copyCollection ?? null,
    slug: element.dataset.copySlug ?? null,
    empty: element.dataset.copyEmpty === 'true',
    locked: element.dataset.copyLocked === 'true',
    fallback: element.dataset.copyFallback ?? null,
    formatted: element.dataset.copyFormatted === 'true',
  }
}

/**
 * Scans for anchors after auth. Runtime registration alone cannot find a field
 * inside a branch that did not render, which is what the build-time manifest is
 * for — this covers everything actually on the page.
 */
export function scanAnchors(root: ParentNode = document): Anchor[] {
  return [...root.querySelectorAll(ANCHOR_SELECTOR)]
    .map(readAnchor)
    .filter((anchor): anchor is Anchor => anchor !== null)
}

/** Stable identity for an anchor across re-scans. */
export function anchorId(anchor: Pick<Anchor, 'scope' | 'locale' | 'field'>): string {
  return `${anchor.locale}:${anchor.scope}:${anchor.field}`
}
