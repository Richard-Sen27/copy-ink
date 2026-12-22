import { useEffect } from 'react'
import { focusableIn } from '../ui/index.js'

/**
 * Brings the field a link pointed at into view, ready to type in. `find` has to
 * keep its identity between renders.
 */
export function useSpotlight(
  root: React.RefObject<HTMLElement | null>,
  field: string | null,
  find: (root: HTMLElement, field: string) => HTMLElement | null,
): void {
  useEffect(() => {
    if (!field || !root.current) return

    const parts = field.split('.')
    let found: HTMLElement | null = null
    // An image's description is edited with the image, so `cover.alt` is `cover`.
    while (!found && parts.length > 0) {
      found = find(root.current, parts.join('.'))
      parts.pop()
    }
    if (!found) return

    const target = found
    target.scrollIntoView({ block: 'center' })
    focusableIn(target)[0]?.focus({ preventScroll: true })
    target.dataset.found = ''
    const timer = setTimeout(() => delete target.dataset.found, 1800)
    return () => {
      clearTimeout(timer)
      delete target.dataset.found
    }
  }, [root, field, find])
}
