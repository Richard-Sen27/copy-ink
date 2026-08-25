export interface Rect {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly height: number
}

export interface Viewport {
  readonly width: number
  readonly height: number
}

export interface Size {
  readonly width: number
  readonly height: number
}

const GAP = 8
const MARGIN = 12

/**
 * Places the popover under its anchor, flipping above when there is no room
 * below, and clamping to the viewport so it is never partly off-screen.
 */
export function popoverPosition(
  anchor: Rect,
  viewport: Viewport,
  size: Size,
): { top: number; left: number } {
  const below = anchor.top + anchor.height + GAP
  const above = anchor.top - size.height - GAP

  const fitsBelow = below + size.height + MARGIN <= viewport.height
  const top = fitsBelow ? below : Math.max(MARGIN, above)

  const centred = anchor.left + anchor.width / 2 - size.width / 2
  const maxLeft = Math.max(MARGIN, viewport.width - size.width - MARGIN)
  const left = Math.min(Math.max(MARGIN, centred), maxLeft)

  return {
    top: Math.min(Math.max(MARGIN, top), Math.max(MARGIN, viewport.height - size.height - MARGIN)),
    left,
  }
}
