import type { Anchor } from './anchors.js'

export const EDITING_ATTRIBUTE = 'data-copy-ink-editing'
export const FOLLOW_ATTRIBUTE = 'data-copy-ink-follow'
export const DIRTY_ATTRIBUTE = 'data-ci-dirty'
export const ACTIVE_ATTRIBUTE = 'data-ci-active'

/**
 * Applies an edit to the live page so the client sees their change in place.
 * Text is written as `textContent` — never as markup — so nothing a client
 * types can become HTML.
 */
export function applyTextOverride(anchor: Anchor, value: string): void {
  anchor.element.textContent = value
  anchor.element.removeAttribute('data-copy-empty')
  anchor.element.setAttribute(DIRTY_ATTRIBUTE, 'true')
}

export function applyImageOverride(anchor: Anchor, url: string, alt: string): void {
  const element = anchor.element

  if (element instanceof HTMLImageElement) {
    element.src = url
    element.alt = alt
    element.removeAttribute('srcset')
  }

  element.setAttribute(DIRTY_ATTRIBUTE, 'true')
}

export function markDirty(anchor: Anchor): void {
  anchor.element.setAttribute(DIRTY_ATTRIBUTE, 'true')
}

export function clearDirty(root: ParentNode = document): void {
  for (const element of root.querySelectorAll(`[${DIRTY_ATTRIBUTE}]`)) {
    element.removeAttribute(DIRTY_ATTRIBUTE)
  }
}

export function setActive(anchor: Anchor | null, root: ParentNode = document): void {
  for (const element of root.querySelectorAll(`[${ACTIVE_ATTRIBUTE}]`)) {
    element.removeAttribute(ACTIVE_ATTRIBUTE)
  }
  anchor?.element.setAttribute(ACTIVE_ATTRIBUTE, 'true')
}

export function enableEditingChrome(doc: Document = document): void {
  doc.body.setAttribute(EDITING_ATTRIBUTE, 'true')
}

export function disableEditingChrome(doc: Document = document): void {
  doc.body.removeAttribute(EDITING_ATTRIBUTE)
  doc.body.removeAttribute(FOLLOW_ATTRIBUTE)
}

/**
 * Marks the page as "the next click belongs to the site", which drops the
 * hover outline and the pointer cursor while the modifier is held.
 */
export function setFollowMode(active: boolean, doc: Document = document): void {
  if (active) doc.body.setAttribute(FOLLOW_ATTRIBUTE, 'true')
  else doc.body.removeAttribute(FOLLOW_ATTRIBUTE)
}
