import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]'

/** Marks the notification area, which stays reachable while a dialog is open. */
export const TOASTS_ATTRIBUTE = 'data-ci-toasts'

function isVisible(element: HTMLElement): boolean {
  if (element.closest('[hidden], [inert]')) return false
  return typeof element.checkVisibility === 'function' ? element.checkVisibility() : true
}

export function focusableIn(container: ParentNode): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.tabIndex >= 0 && isVisible(element),
  )
}

/** `document.activeElement` stops at a shadow host; this looks inside. */
export function deepActiveElement(doc: Document = document): HTMLElement | null {
  let active = doc.activeElement
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
  return active instanceof HTMLElement ? active : null
}

interface Scope {
  readonly container: HTMLElement
  readonly trap: boolean
  readonly escape: () => void
}

/** Open layers, innermost last. Only the last one answers to the keyboard. */
const scopes: Scope[] = []

function onKeyDown(event: KeyboardEvent): void {
  const scope = scopes.at(-1)
  // Escape while composing closes the input method's window, not ours.
  if (!scope || event.isComposing) return

  if (event.key === 'Escape') {
    event.preventDefault()
    // The host page may have a dialog of its own listening for the same key.
    event.stopPropagation()
    scope.escape()
    return
  }

  if (event.key !== 'Tab' || !scope.trap) return

  const root = scope.container.getRootNode() as Document | ShadowRoot
  const toasts = root.querySelector(`[${TOASTS_ATTRIBUTE}]`)
  const stops = [...focusableIn(scope.container), ...(toasts ? focusableIn(toasts) : [])]

  if (stops.length === 0) {
    event.preventDefault()
    scope.container.focus()
    return
  }

  const index = stops.indexOf(deepActiveElement(scope.container.ownerDocument)!)
  const inside = index !== -1 || scope.container.contains(root.activeElement)
  const step = event.shiftKey ? -1 : 1
  const last = focusableIn(scope.container).length - 1

  // Between two neighbours the browser already does the right thing. It only
  // needs help at the edges, and on the jump between dialog and notifications.
  const leaving =
    !inside ||
    (index === -1 && event.shiftKey) ||
    (step === 1 && (index === last || index === stops.length - 1)) ||
    (step === -1 && (index === 0 || index === last + 1))

  if (!leaving) return

  event.preventDefault()
  const next = !inside || index === -1 ? (step === 1 ? 0 : stops.length - 1) : (index + step + stops.length) % stops.length
  stops[next]!.focus()
}

export interface FocusScopeOptions {
  readonly active: boolean
  readonly onEscape: () => void
  /** Keeps Tab inside. Defaults to true; a non-modal popover passes false. */
  readonly trap?: boolean
  /** Focused on opening. Otherwise `[data-autofocus]`, then the first control. */
  readonly initialFocus?: RefObject<HTMLElement | null>
  /** Focused on closing when whatever had focus before is gone, e.g. a deleted row. */
  readonly returnFocus?: RefObject<HTMLElement | null>
}

/**
 * Moves focus into a layer when it opens and back to where it was when it
 * closes. Layers nest: a confirmation over a drawer takes the keyboard until it
 * closes.
 */
export function useFocusScope(ref: RefObject<HTMLElement | null>, options: FocusScopeOptions): void {
  const latest = useRef(options)
  useLayoutEffect(() => {
    latest.current = options
  })

  const { active, trap = true } = options

  useEffect(() => {
    const container = ref.current
    if (!active || !container) return

    const previous = deepActiveElement(container.ownerDocument)
    const scope: Scope = { container, trap, escape: () => latest.current.onEscape() }

    if (scopes.length === 0) document.addEventListener('keydown', onKeyDown, true)
    scopes.push(scope)

    if (!container.contains(previous)) {
      const target =
        latest.current.initialFocus?.current ??
        container.querySelector<HTMLElement>('[data-autofocus]') ??
        focusableIn(container).find((element) => !element.hasAttribute('data-dismiss')) ??
        container
      target.focus()
    }

    return () => {
      scopes.splice(scopes.indexOf(scope), 1)
      if (scopes.length === 0) document.removeEventListener('keydown', onKeyDown, true)

      // Someone may have moved on already, by clicking elsewhere on the page.
      const current = deepActiveElement(container.ownerDocument)
      const adrift = current === null || current === document.body || container.contains(current) || !current.isConnected
      if (!adrift) return

      const back = previous?.isConnected && previous !== document.body ? previous : latest.current.returnFocus?.current
      back?.focus()
    }
  }, [active, trap, ref])
}
