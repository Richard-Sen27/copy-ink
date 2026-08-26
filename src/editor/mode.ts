/**
 * Edit mode intercepts clicks so a field opens its popover. View mode leaves
 * the page entirely alone, so a client can use the site — follow links, open
 * menus, submit forms — without signing out first.
 */
export type EditorMode = 'edit' | 'view'

const STORAGE_KEY = 'copy-ink:mode'

/**
 * Storage is unavailable outright in some privacy modes — reading it there
 * throws rather than returning null — so every access is guarded.
 */
function sessionStore(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null
  }
}

/**
 * The mode outlives a navigation: a client who switched to view mode to click
 * through the site should not land back in edit mode on the next page.
 */
export function readMode(): EditorMode {
  try {
    return sessionStore()?.getItem(STORAGE_KEY) === 'view' ? 'view' : 'edit'
  } catch {
    return 'edit'
  }
}

export function storeMode(mode: EditorMode): void {
  try {
    sessionStore()?.setItem(STORAGE_KEY, mode)
  } catch {
    // A mode that cannot be remembered is a smaller problem than a crash.
  }
}

/**
 * True for a click the browser already treats specially — ⌘/Ctrl, Shift, Alt,
 * or any button but the primary one. Edit mode lets these through untouched,
 * which is how a client follows a link whose own text is an editable field.
 */
export function isPassThroughClick(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0
}

/** The documented modifier: ⌘ on macOS, Ctrl everywhere else. */
export function isFollowModifier(event: KeyboardEvent | MouseEvent): boolean {
  return event.metaKey || event.ctrlKey
}
