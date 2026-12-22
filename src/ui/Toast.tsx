import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { IconButton, Button } from './Button.js'
import { copy } from './copy.js'
import { deepActiveElement, TOASTS_ATTRIBUTE } from './focus.js'
import { Icon } from './icons.js'

export interface ToastOptions {
  message: string
  tone?: 'neutral' | 'success' | 'error'
  /** One thing to do about it, typically Undo. */
  action?: { label: string; onSelect: () => void }
  /** Milliseconds, or null to stay until dismissed. Errors stay by default. */
  duration?: number | null
}

export interface Toaster {
  /** Shows and announces a message. Returns an id for `dismiss`. */
  show: (toast: ToastOptions) => number
  dismiss: (id: number) => void
  /** Takes everything down, for when an Undo on offer would no longer be true. */
  clear: () => void
  /** Tells screen readers something that sighted users can already see. */
  announce: (message: string) => void
}

interface Entry extends ToastOptions {
  readonly id: number
}

const ToastContext = createContext<Toaster | null>(null)

const MAX_VISIBLE = 3
const DEFAULT_MS = 5000
/** Long enough to read, change one's mind and reach the button. */
const WITH_ACTION_MS = 10000

export function useToast(): Toaster {
  const toaster = useContext(ToastContext)
  if (!toaster) throw new Error('copy-ink UI has to be rendered inside <UiRoot>.')
  return toaster
}

/**
 * The live regions exist from the start and only their text changes. One added
 * together with its message is announced by some screen readers and not others.
 */
export function ToastProvider({ children }: { children: React.ReactNode }): React.ReactNode {
  const [entries, setEntries] = useState<readonly Entry[]>([])
  const [polite, setPolite] = useState('')
  const [urgent, setUrgent] = useState('')
  const nextId = useRef(1)

  const say = useCallback((message: string, set: (value: string) => void) => {
    // The same sentence twice is no change at all, unless something differs.
    set('')
    setTimeout(() => set(message), 50)
  }, [])

  const toaster = useMemo<Toaster>(() => {
    const dismiss = (id: number): void =>
      setEntries((previous) => previous.filter((entry) => entry.id !== id))

    return {
      dismiss,
      clear: () => setEntries([]),
      announce: (message) => say(message, setPolite),
      show: (toast) => {
        const id = nextId.current++
        setEntries((previous) =>
          // One Undo at a time, for the last thing done. Two leave one guessing.
          [...previous.filter((entry) => !(toast.action && entry.action)), { ...toast, id }].slice(-MAX_VISIBLE),
        )
        say(toast.message, toast.tone === 'error' ? setUrgent : setPolite)
        return id
      },
    }
  }, [say])

  return (
    <ToastContext.Provider value={toaster}>
      {children}
      <div className="ci-sr" role="status">
        {polite}
      </div>
      <div className="ci-sr" role="alert">
        {urgent}
      </div>
      <div
        className="ci-toasts"
        role={entries.length > 0 ? 'region' : undefined}
        aria-label={entries.length > 0 ? copy.notifications : undefined}
        {...{ [TOASTS_ATTRIBUTE]: '' }}
      >
        {entries.map((entry) => (
          <Toast key={entry.id} entry={entry} onDismiss={() => toaster.dismiss(entry.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function Toast({ entry, onDismiss }: { entry: Entry; onDismiss: () => void }): React.ReactNode {
  const { action, tone = 'neutral' } = entry
  const duration =
    entry.duration !== undefined
      ? entry.duration
      : tone === 'error'
        ? null
        : action
          ? WITH_ACTION_MS
          : DEFAULT_MS

  const ref = useRef<HTMLDivElement | null>(null)
  const cameFrom = useRef<HTMLElement | null>(null)
  const [held, setHeld] = useState(false)
  const latest = useRef(onDismiss)
  latest.current = onDismiss

  useEffect(() => {
    if (duration === null || held) return
    const timer = setTimeout(() => latest.current(), duration)
    return () => clearTimeout(timer)
  }, [duration, held])

  const leave = (): void => {
    // Dismissing removes the focused button; without this the keyboard user
    // would be back at the top of the page.
    if (ref.current?.contains(deepActiveElement())) cameFrom.current?.focus()
    onDismiss()
  }

  return (
    <div
      ref={ref}
      className="ci-toast"
      data-tone={tone}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={(event) => {
        setHeld(true)
        const from = event.relatedTarget
        if (from instanceof HTMLElement && !ref.current?.contains(from)) cameFrom.current = from
      }}
      onBlur={() => setHeld(false)}
    >
      {tone === 'neutral' ? null : <Icon name={tone === 'success' ? 'check' : 'warning'} />}
      <p>{entry.message}</p>
      {action ? (
        <Button
          size="sm"
          onClick={() => {
            leave()
            action.onSelect()
          }}
        >
          {action.label}
        </Button>
      ) : null}
      <IconButton icon="close" size="sm" label={copy.close} onClick={leave} />
    </div>
  )
}
