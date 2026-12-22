/** On the root element of the admin page, for as long as it is on screen. */
export const ADMIN_ATTRIBUTE = 'data-copy-ink-admin'

const CHANGED = 'copy-ink:admin'

/**
 * Whether the admin page is showing. Read from the document rather than the
 * address, which a host can put behind a locale prefix, a rewrite or a base path.
 */
export function isAdminOpen(): boolean {
  return document.querySelector(`[${ADMIN_ATTRIBUTE}]`) !== null
}

/** The root layout outlives a navigation, so the on-page editor has to be told. */
export function announceAdmin(): void {
  window.dispatchEvent(new Event(CHANGED))
}

export function subscribeAdmin(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener)
  return () => window.removeEventListener(CHANGED, listener)
}
