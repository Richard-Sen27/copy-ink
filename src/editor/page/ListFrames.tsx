import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../../ui/index.js'
import { rectOf, type OpenRequest, type PageField } from './layer.js'
import { words } from './words.js'

export interface ListFramesProps {
  fields: readonly PageField[]
  hovered: string | null
  active: string | null
  isChanged: (field: PageField) => boolean
  onOpen: (request: OpenRequest) => void
}

/**
 * Outlines for lists. Their wrapper has no box, so that the site's flex and
 * grid layouts keep working, and CSS has nothing to draw an outline around.
 * The button is also how a keyboard reaches a list.
 */
export function ListFrames(props: ListFramesProps): React.ReactNode {
  return props.fields.map((field) => (
    <Frame
      key={field.id}
      field={field}
      lit={field.id === props.hovered || field.id === props.active}
      changed={props.isChanged(field)}
      onOpen={() => props.onOpen({ field, control: null })}
    />
  ))
}

const PADDING = 5

function Frame(props: { field: PageField; lit: boolean; changed: boolean; onOpen: () => void }): React.ReactNode {
  const { field, lit, changed } = props
  const ref = useRef<HTMLDivElement | null>(null)
  const latest = useRef(field)
  latest.current = field
  const [focused, setFocused] = useState(false)

  const place = (): void => {
    const element = ref.current
    const rect = rectOf(latest.current)
    if (!element) return
    element.hidden = rect === null
    if (!rect) return
    element.style.transform = `translate(${rect.left - PADDING}px, ${rect.top - PADDING}px)`
    element.style.width = `${rect.width + PADDING * 2}px`
    element.style.height = `${rect.height + PADDING * 2}px`
  }

  // Whatever made the page render again may have moved the list.
  useLayoutEffect(place)

  useEffect(() => {
    let frame = 0
    const schedule = (): void => {
      frame ||= requestAnimationFrame(() => {
        frame = 0
        place()
      })
    }
    // Images and fonts arrive late and push things around without an event.
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    resized?.observe(document.body)
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      resized?.disconnect()
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
    }
  }, [])

  return (
    <div ref={ref} className="ci-frame" data-lit={lit || focused ? '' : undefined} data-changed={changed ? '' : undefined}>
      <Button
        size="sm"
        icon="edit"
        onFocus={() => {
          setFocused(true)
          latest.current.elements[0]?.firstElementChild?.scrollIntoView?.({ block: 'nearest' })
        }}
        onBlur={() => setFocused(false)}
        onClick={props.onOpen}
      >
        {words.editThis(field.label)}
      </Button>
    </div>
  )
}
