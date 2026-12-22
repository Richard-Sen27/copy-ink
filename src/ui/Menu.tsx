import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Button, IconButton } from './Button.js'
import { useFocusScope } from './focus.js'
import { Icon, type IconName } from './icons.js'
import { Layer } from './root.js'

export interface MenuItem {
  label: string
  icon?: IconName
  onSelect?: () => void
  /** Makes the item a link. */
  href?: string
  danger?: boolean
  disabled?: boolean
  /** Draws a line above, to set the item apart. */
  separated?: boolean
}

export interface MenuProps {
  /** Names the button, e.g. "More actions for About us". */
  label: string
  items: readonly MenuItem[]
  icon?: IconName
  /** Visible text for the button; it is icon-only without. */
  text?: string
  size?: 'sm' | 'md'
  variant?: 'secondary' | 'ghost'
  disabled?: boolean
}

const GAP = 4
const MARGIN = 8

/** Below the button, or above when there is no room, opening towards the middle. */
function place(trigger: DOMRect, menu: HTMLElement): { top: number; left: number } {
  const { offsetWidth: width, offsetHeight: height } = menu
  const below = trigger.bottom + GAP
  const top = below + height + MARGIN <= window.innerHeight ? below : trigger.top - GAP - height

  return {
    top: Math.max(MARGIN, top),
    left: Math.max(MARGIN, Math.min(trigger.left < window.innerWidth / 2 ? trigger.left : trigger.right - width, window.innerWidth - width - MARGIN)),
  }
}

export function Menu(props: MenuProps): React.ReactNode {
  const { icon = 'more', size = 'md', variant = 'ghost', text } = props
  const [open, setOpen] = useState<false | 'first' | 'last'>(false)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const id = useId()

  const shared = {
    ref: trigger,
    size,
    variant,
    disabled: props.disabled,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': open !== false,
    'aria-controls': open ? id : undefined,
    onClick: () => setOpen(open ? false : 'first'),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      setOpen(event.key === 'ArrowDown' ? 'first' : 'last')
    },
  }

  return (
    <>
      {text === undefined ? (
        <IconButton {...shared} icon={icon} label={props.label} />
      ) : (
        <Button {...shared} icon={props.icon} aria-label={props.label === text ? undefined : props.label}>
          {text}
          <Icon name="chevron-down" size={14} />
        </Button>
      )}
      {open ? (
        <Layer>
          <Popup
            id={id}
            label={props.label}
            items={props.items}
            trigger={trigger}
            from={open}
            onClose={() => setOpen(false)}
          />
        </Layer>
      ) : null}
    </>
  )
}

interface PopupProps {
  id: string
  label: string
  items: readonly MenuItem[]
  trigger: React.RefObject<HTMLButtonElement | null>
  from: 'first' | 'last'
  onClose: () => void
}

function Popup({ id, label, items, trigger, from, onClose }: PopupProps): React.ReactNode {
  const ref = useRef<HTMLDivElement | null>(null)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)
  const typed = useRef({ text: '', at: 0 })

  const entries = (): HTMLElement[] => [
    ...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
  ]

  useFocusScope(ref, { active: true, trap: false, onEscape: onClose })

  useLayoutEffect(() => {
    if (ref.current && trigger.current) setPosition(place(trigger.current.getBoundingClientRect(), ref.current))
  }, [trigger])

  useEffect(() => {
    const list = entries()
    ;(from === 'first' ? list[0] : list.at(-1))?.focus()
  }, [from])

  useEffect(() => {
    const onPointerDown = (event: Event): void => {
      const path = event.composedPath()
      if (!path.includes(ref.current!) && !path.includes(trigger.current!)) onClose()
    }
    // The menu is fixed in place, so once its button moves it belongs to nothing.
    const onScroll = (event: Event): void => {
      if (event.composedPath()[0] !== ref.current) onClose()
    }

    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose, trigger])

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const list = entries()
    const index = list.indexOf(event.target as HTMLElement)
    const go = (next: number): void => {
      event.preventDefault()
      list[(next + list.length) % list.length]?.focus()
    }

    if (event.key === 'ArrowDown') go(index + 1)
    else if (event.key === 'ArrowUp') go(index - 1)
    else if (event.key === 'Home') go(0)
    else if (event.key === 'End') go(-1)
    else if (event.key === 'Tab') onClose()
    else if (event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey) {
      const now = Date.now()
      typed.current = {
        text: (now - typed.current.at < 600 ? typed.current.text : '') + event.key.toLowerCase(),
        at: now,
      }
      list.find((entry) => entry.textContent?.toLowerCase().startsWith(typed.current.text))?.focus()
    }
  }

  return (
    <div
      ref={ref}
      id={id}
      className="ci-menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={position ?? { top: 0, left: 0, opacity: 0 }}
      onKeyDown={onKeyDown}
    >
      {items.map((item) => {
        const shared = {
          className: 'ci-menu-item',
          role: 'menuitem',
          tabIndex: -1,
          'aria-disabled': item.disabled || undefined,
          'data-danger': item.danger ? '' : undefined,
          onClick: (event: React.MouseEvent) => {
            if (item.disabled) return event.preventDefault()
            onClose()
            // Closing hands focus back to the button first, so an action that
            // moves focus itself, or opens a dialog, starts from there.
            trigger.current?.focus()
            item.onSelect?.()
          },
        }
        const content = (
          <>
            {item.icon ? <Icon name={item.icon} /> : null}
            {item.label}
          </>
        )

        return (
          <div key={item.label} role="none">
            {item.separated ? <div className="ci-menu-sep" role="separator" /> : null}
            {item.href === undefined ? (
              <button type="button" {...shared}>
                {content}
              </button>
            ) : (
              <a href={item.href} {...shared}>
                {content}
              </a>
            )}
          </div>
        )
      })}
    </div>
  )
}
