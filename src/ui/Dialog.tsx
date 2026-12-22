import { useEffect, useId, useRef, type RefObject } from 'react'
import { Button, IconButton } from './Button.js'
import { copy } from './copy.js'
import { useFocusScope } from './focus.js'
import { Layer } from './root.js'

export interface DialogProps {
  open: boolean
  /** Close button, Escape or a click outside. The caller decides whether to. */
  onClose: () => void
  /** Escape, where it means something else than closing. */
  onEscape?: () => void
  title: string
  description?: React.ReactNode
  size?: 'sm' | 'md' | 'lg'
  /** Buttons, main action last. Stays in view while the body scrolls. */
  footer?: React.ReactNode
  /** False while closing by accident would lose something. Escape still asks. */
  closeOnOutsideClick?: boolean
  initialFocus?: RefObject<HTMLElement | null>
  returnFocus?: RefObject<HTMLElement | null>
  /** Leaves the page behind undimmed, to watch it change while editing. */
  seeThrough?: boolean
  children?: React.ReactNode
}

interface SurfaceProps extends DialogProps {
  placement: 'center' | 'right' | 'left' | 'bottom'
  role?: 'dialog' | 'alertdialog'
}

let locks = 0
let unlock: (() => void) | null = null

/** Holds the page still behind a dialog, without the jump a vanishing scrollbar causes. */
function lockScroll(): () => void {
  locks += 1

  if (locks === 1) {
    const { style, clientWidth } = document.documentElement
    const { overflow, paddingRight } = style
    const scrollbar = window.innerWidth - clientWidth

    style.overflow = 'hidden'
    if (scrollbar > 0) style.paddingRight = `${scrollbar}px`

    unlock = () => {
      style.overflow = overflow
      style.paddingRight = paddingRight
    }
  }

  return () => {
    locks -= 1
    if (locks === 0) unlock?.()
  }
}

function Surface(props: SurfaceProps): React.ReactNode {
  if (!props.open) return null
  return (
    <Layer>
      <OpenSurface {...props} />
    </Layer>
  )
}

function OpenSurface(props: SurfaceProps): React.ReactNode {
  const { placement, role = 'dialog', closeOnOutsideClick = true } = props
  const ref = useRef<HTMLDivElement | null>(null)
  const pressedOutside = useRef(false)
  const id = useId()

  useFocusScope(ref, {
    active: true,
    onEscape: props.onEscape ?? props.onClose,
    initialFocus: props.initialFocus,
    returnFocus: props.returnFocus,
  })

  useEffect(lockScroll, [])

  // The keyboard of a phone covers the page instead of making it smaller.
  useEffect(() => {
    const visual = window.visualViewport
    const overlay = ref.current?.parentElement
    if (!visual || !overlay) return
    const fit = (): void => {
      const covered = visual.scale > 1.01 ? 0 : window.innerHeight - visual.height - visual.offsetTop
      overlay.style.bottom = covered > 60 ? `${covered}px` : ''
      overlay.style.top = covered > 60 ? `${visual.offsetTop}px` : ''
    }
    fit()
    visual.addEventListener('resize', fit)
    visual.addEventListener('scroll', fit)
    return () => {
      visual.removeEventListener('resize', fit)
      visual.removeEventListener('scroll', fit)
    }
  }, [])

  return (
    <div
      className="ci-overlay"
      data-placement={placement}
      data-role={role}
      data-see-through={props.seeThrough ? '' : undefined}
      // Selecting text and letting go outside is not a wish to close.
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        if (closeOnOutsideClick && pressedOutside.current && event.target === event.currentTarget) props.onClose()
      }}
    >
      <div
        ref={ref}
        className="ci-dialog"
        data-size={props.size}
        role={role}
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={props.description ? `${id}-description` : undefined}
        tabIndex={-1}
      >
        <div className="ci-dialog-head">
          <div className="ci-dialog-title">
            <h2 id={`${id}-title`}>{props.title}</h2>
            {props.description ? <p id={`${id}-description`}>{props.description}</p> : null}
          </div>
          {role === 'dialog' ? (
            <IconButton icon="close" label={copy.close} data-dismiss="" onClick={props.onClose} />
          ) : null}
        </div>
        {props.children ? <div className="ci-dialog-body">{props.children}</div> : null}
        {props.footer ? <div className="ci-dialog-foot">{props.footer}</div> : null}
      </div>
    </div>
  )
}

/** Centred on a desktop, a sheet from the bottom edge on a phone. */
export function Dialog(props: DialogProps): React.ReactNode {
  return <Surface {...props} placement="center" />
}

/** Full height at the side, for a form next to the list it belongs to. */
export function Drawer({ side = 'right', ...props }: DialogProps & { side?: 'left' | 'right' }): React.ReactNode {
  return <Surface {...props} placement={side} />
}

export function BottomSheet(props: DialogProps): React.ReactNode {
  return <Surface {...props} placement="bottom" />
}

export interface ConfirmDialogProps {
  open: boolean
  title: string
  /** What will happen, and whether it can be undone. */
  message: React.ReactNode
  /** The action itself, e.g. "Delete post", never "OK". */
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
  returnFocus?: RefObject<HTMLElement | null>
}

export function ConfirmDialog(props: ConfirmDialogProps): React.ReactNode {
  const cancel = useRef<HTMLButtonElement | null>(null)

  return (
    <Surface
      open={props.open}
      placement="center"
      role="alertdialog"
      size="sm"
      title={props.title}
      description={props.message}
      onClose={props.onCancel}
      closeOnOutsideClick={false}
      // Enter pressed out of habit should not be what deletes something.
      initialFocus={props.danger ? cancel : undefined}
      returnFocus={props.returnFocus}
      footer={
        <>
          <Button ref={cancel} onClick={props.onCancel}>
            {props.cancelLabel ?? copy.cancel}
          </Button>
          <Button
            variant={props.danger ? 'danger' : 'primary'}
            busy={props.busy}
            data-autofocus={props.danger ? undefined : ''}
            onClick={props.onConfirm}
          >
            {props.confirmLabel}
          </Button>
        </>
      }
    />
  )
}
