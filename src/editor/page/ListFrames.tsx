import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../../ui/index.js'
import { spotKey, spotsOf, visibleRectOf, type OpenRequest, type PageField } from './layer.js'
import { words } from './words.js'

export interface ListFramesProps {
  fields: readonly PageField[]
  hovered: string | null
  active: string | null
  /** Something is open already, so naming what a click would open is noise. */
  quiet: boolean
  isChanged: (field: PageField) => boolean
  onOpen: (request: OpenRequest) => void
}

/**
 * Outlines for lists. Their wrapper has no box, so that the site's flex and
 * grid layouts keep working, and CSS has nothing to draw an outline around.
 * The button is also how a keyboard reaches a list.
 */
export function ListFrames(props: ListFramesProps): React.ReactNode {
  return props.fields.flatMap(spotsOf).map((field) => (
    <Frame
      key={spotKey(field)}
      field={field}
      lit={spotKey(field) === props.active || (spotKey(field) === props.hovered && !props.quiet)}
      quiet={props.quiet}
      changed={props.isChanged(field)}
      onOpen={() => props.onOpen({ field, control: null })}
    />
  ))
}

const PADDING = 5

function Frame(props: { field: PageField; lit: boolean; quiet: boolean; changed: boolean; onOpen: () => void }): React.ReactNode {
  const { field, lit, quiet, changed } = props
  const ref = useRef<HTMLDivElement | null>(null)
  const latest = useRef(field)
  latest.current = field
  const [focused, setFocused] = useState(false)

  const place = (): void => {
    const element = ref.current
    if (!element) return
    const { rect, scrolledAway } = visibleRectOf(latest.current)
    element.hidden = rect === null
    element.toggleAttribute('data-away', scrolledAway)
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
    // A menu opening moves nothing around it. It changes an attribute, and may
    // take a moment to slide in.
    const revealed = new MutationObserver(schedule)
    revealed.observe(document.documentElement, {
      subtree: true,
      attributeFilter: ['class', 'style', 'hidden', 'open', 'aria-expanded', 'aria-hidden', 'data-state'],
    })
    window.addEventListener('transitionend', schedule, true)
    window.addEventListener('animationend', schedule, true)
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      resized?.disconnect()
      revealed.disconnect()
      window.removeEventListener('transitionend', schedule, true)
      window.removeEventListener('animationend', schedule, true)
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
    }
  }, [])

  return (
    <div ref={ref} className="ci-frame" data-lit={lit || focused ? '' : undefined} data-quiet={quiet ? '' : undefined} data-changed={changed ? '' : undefined}>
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
