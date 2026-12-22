import { useCallback, useEffect, useRef, useState } from 'react'

export interface RowDrag {
  readonly from: number
  readonly to: number
  readonly offset: number
  readonly height: number
}

/** How close to the edge of the list a drag starts scrolling it, and how fast at most. */
const EDGE = 72
const SPEED = 18

/**
 * Drags a table row by its handle, scrolling the list along near its edges.
 * Escape puts the row back.
 */
export function useRowDrag(
  body: React.RefObject<HTMLElement | null>,
  onMove: (from: number, to: number) => void,
): { drag: RowDrag | null; start: (event: React.PointerEvent, from: number) => void } {
  const [drag, setDrag] = useState<RowDrag | null>(null)
  const latest = useRef(onMove)
  latest.current = onMove
  const abort = useRef<(() => void) | null>(null)

  useEffect(() => () => abort.current?.(), [])

  const start = useCallback(
    (event: React.PointerEvent, from: number) => {
      if (event.button !== 0 || !body.current) return
      event.preventDefault()

      const scroller = body.current.closest<HTMLElement>('.st-scroll')
      const boxes = [...body.current.children].map((row) => row.getBoundingClientRect())
      const own = boxes[from]!
      const origin = event.clientY
      const scrolled = scroller?.scrollTop ?? 0
      let pointer = event.clientY
      let to = from
      let frame = 0

      const update = (): void => {
        const offset = pointer - origin + (scroller?.scrollTop ?? 0) - scrolled
        const centre = own.top + own.height / 2 + offset
        to = from
        while (to > 0 && centre < boxes[to - 1]!.top + boxes[to - 1]!.height / 2) to -= 1
        while (to < boxes.length - 1 && centre > boxes[to + 1]!.top + boxes[to + 1]!.height / 2) to += 1
        setDrag({ from, to, offset, height: own.height })
      }

      const scroll = (): void => {
        if (scroller) {
          const { top, bottom } = scroller.getBoundingClientRect()
          const pull = pointer < top + EDGE ? pointer - top - EDGE : pointer > bottom - EDGE ? pointer - bottom + EDGE : 0
          if (pull !== 0) {
            const before = scroller.scrollTop
            scroller.scrollTop += Math.max(-1, Math.min(1, pull / EDGE)) * SPEED
            if (scroller.scrollTop !== before) update()
          }
        }
        frame = requestAnimationFrame(scroll)
      }

      const onPointerMove = (moved: PointerEvent): void => {
        pointer = moved.clientY
        update()
      }
      const finish = (commit: boolean): void => {
        abort.current = null
        cancelAnimationFrame(frame)
        document.removeEventListener('pointermove', onPointerMove)
        document.removeEventListener('pointerup', onUp)
        document.removeEventListener('pointercancel', onCancel)
        window.removeEventListener('keydown', onKey, true)
        setDrag(null)
        if (commit && to !== from) latest.current(from, to)
      }
      const onUp = (): void => finish(true)
      const onCancel = (): void => finish(false)
      const onKey = (pressed: KeyboardEvent): void => {
        if (pressed.key !== 'Escape') return
        pressed.stopImmediatePropagation()
        pressed.preventDefault()
        finish(false)
      }

      document.addEventListener('pointermove', onPointerMove)
      document.addEventListener('pointerup', onUp)
      document.addEventListener('pointercancel', onCancel)
      window.addEventListener('keydown', onKey, true)
      abort.current = onCancel
      frame = requestAnimationFrame(scroll)
    },
    [body],
  )

  return { drag, start }
}

/** How far a row steps aside for the one being dragged. */
export function shiftOf(drag: RowDrag | null, index: number): number {
  if (!drag) return 0
  if (index === drag.from) return drag.offset
  if (index > drag.from && index <= drag.to) return -drag.height
  if (index < drag.from && index >= drag.to) return drag.height
  return 0
}
