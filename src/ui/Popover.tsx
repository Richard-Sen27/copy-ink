import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { TOASTS_ATTRIBUTE, useFocusScope } from './focus.js'
import { Layer } from './root.js'

export interface PopoverProps {
  /** Where on the page it belongs; asked again whenever something moves. */
  anchor: () => DOMRect | null
  label: string
  /** Escape. */
  onEscape: () => void
  /** A press anywhere else. What it lands on still gets it. */
  onOutside: () => void
  returnFocus?: RefObject<HTMLElement | null>
  size?: 'sm' | 'md'
  children: React.ReactNode
}

const GAP = 10
const MARGIN = 8

/**
 * Below the anchor, above it when there is more room there, and always within
 * what is visible: on a phone that is what the on-screen keyboard leaves over.
 */
export function placePopover(
  anchor: Pick<DOMRect, 'top' | 'bottom' | 'left'>,
  size: { readonly width: number; readonly height: number },
  view: { readonly top: number; readonly left: number; readonly width: number; readonly height: number },
): { top: number; left: number } {
  const bottom = view.top + view.height
  const below = anchor.bottom + GAP
  const above = anchor.top - GAP - size.height
  const fitsBelow = below + size.height + MARGIN <= bottom
  const top = fitsBelow || (above < view.top + MARGIN && bottom - anchor.bottom >= anchor.top - view.top) ? below : above

  return {
    top: Math.max(view.top + MARGIN, Math.min(top, bottom - size.height - MARGIN)),
    left: Math.max(view.left + MARGIN, Math.min(anchor.left, view.left + view.width - size.width - MARGIN)),
  }
}

/** A small form next to what it is about. Leaves the page usable around it. */
export function Popover(props: PopoverProps): React.ReactNode {
  return (
    <Layer>
      <OpenPopover {...props} />
    </Layer>
  )
}

function OpenPopover(props: PopoverProps): React.ReactNode {
  const ref = useRef<HTMLDivElement | null>(null)
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })

  useFocusScope(ref, {
    active: true,
    trap: false,
    onEscape: props.onEscape,
    returnFocus: props.returnFocus,
  })

  useLayoutEffect(() => {
    let frame = 0
    const update = (): void => {
      frame = 0
      const element = ref.current
      const anchor = latest.current.anchor()
      if (!element || !anchor) return

      const visual = window.visualViewport
      const { top, left } = placePopover(
        anchor,
        { width: element.offsetWidth, height: element.offsetHeight },
        visual
          ? { top: visual.offsetTop, left: visual.offsetLeft, width: visual.width, height: visual.height }
          : { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight },
      )
      element.style.top = `${top}px`
      element.style.left = `${left}px`
    }
    const schedule = (): void => {
      frame ||= requestAnimationFrame(update)
    }

    update()
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    if (ref.current) resized?.observe(ref.current)
    // Capturing, because it is often something inside the page that scrolls.
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('resize', schedule)
    window.visualViewport?.addEventListener('scroll', schedule)

    return () => {
      cancelAnimationFrame(frame)
      resized?.disconnect()
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
      window.visualViewport?.removeEventListener('resize', schedule)
      window.visualViewport?.removeEventListener('scroll', schedule)
    }
  }, [])

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      const path = event.composedPath()
      const inside = path.some(
        (node) => node === ref.current || (node instanceof Element && node.hasAttribute(TOASTS_ATTRIBUTE)),
      )
      if (!inside) latest.current.onOutside()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [])

  return (
    <div ref={ref} className="ci-popover" data-size={props.size} role="dialog" aria-label={props.label} tabIndex={-1}>
      {props.children}
    </div>
  )
}
