import { useId, useRef } from 'react'
import { Button, IconButton } from './Button.js'
import { copy, type Problem } from './copy.js'
import { Icon, type IconName } from './icons.js'

export interface TagProps {
  tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger'
  children: React.ReactNode
}

export function Tag({ tone = 'neutral', children }: TagProps): React.ReactNode {
  return (
    <span className="ci-tag" data-tone={tone}>
      {children}
    </span>
  )
}

export interface Tab {
  id: string
  label: string
  count?: number
}

export interface TabsProps {
  /** Names the set of tabs for screen readers. */
  label: string
  tabs: readonly Tab[]
  active: string
  onChange: (id: string) => void
  /** Content of the active tab. */
  children: React.ReactNode
}

export function Tabs({ label, tabs, active, onChange, children }: TabsProps): React.ReactNode {
  const id = useId()
  const list = useRef<HTMLDivElement | null>(null)

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const index = tabs.findIndex((tab) => tab.id === active)
    const next = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: tabs.length - 1,
    }[event.key]
    if (next === undefined) return

    event.preventDefault()
    const target = (next + tabs.length) % tabs.length
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[target]?.focus()
    onChange(tabs[target]!.id)
  }

  return (
    <div>
      <div ref={list} className="ci-tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className="ci-tab"
            role="tab"
            id={`${id}-${tab.id}`}
            aria-selected={tab.id === active}
            aria-controls={`${id}-panel`}
            tabIndex={tab.id === active ? 0 : -1}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
            {tab.count === undefined ? null : <span className="ci-tab-count">{tab.count}</span>}
          </button>
        ))}
      </div>
      <div className="ci-tabpanel" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${active}`}>
        {children}
      </div>
    </div>
  )
}

export interface SearchInputProps {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  autoFocus?: boolean
  ref?: React.Ref<HTMLInputElement>
}

export function SearchInput(props: SearchInputProps): React.ReactNode {
  const wrapper = useRef<HTMLDivElement | null>(null)

  const clear = (): void => {
    props.onChange('')
    wrapper.current?.querySelector('input')?.focus()
  }

  return (
    <div className="ci-search" ref={wrapper}>
      <Icon name="search" />
      <input
        ref={props.ref}
        className="ci-input"
        type="search"
        aria-label={props.label}
        placeholder={props.placeholder ?? props.label}
        value={props.value}
        autoFocus={props.autoFocus}
        autoComplete="off"
        onChange={(event) => props.onChange(event.target.value)}
      />
      {props.value === '' ? null : <IconButton icon="close" size="sm" label={copy.clearSearch} onClick={clear} />}
    </div>
  )
}

export interface EmptyStateProps {
  title: string
  icon?: IconName
  action?: { label: string; icon?: IconName; onSelect: () => void }
  children?: React.ReactNode
}

export function EmptyState({ title, icon, action, children }: EmptyStateProps): React.ReactNode {
  return (
    <div className="ci-empty">
      {icon ? <Icon name={icon} size={22} /> : null}
      <h3>{title}</h3>
      {children ? <p>{children}</p> : null}
      {action ? (
        <Button icon={action.icon} onClick={action.onSelect}>
          {action.label}
        </Button>
      ) : null}
    </div>
  )
}

const WIDTHS = ['62%', '94%', '78%', '88%', '54%']

export function Skeleton({ lines = 3, label = copy.loading }: { lines?: number; label?: string }): React.ReactNode {
  return (
    <div className="ci-skeleton">
      <span className="ci-sr">{label}</span>
      {Array.from({ length: lines }, (_, index) => (
        <i key={index} style={{ width: WIDTHS[index % WIDTHS.length] }} />
      ))}
    </div>
  )
}

export interface InlineErrorProps {
  /** From `describeProblem`, or just a title and a message. */
  problem: Pick<Problem, 'title' | 'message'> & Partial<Problem>
  /** Shown as a button when the problem has an `actionLabel`. */
  onAction?: () => void
}

/** A problem shown where it happened, with the way out of it. */
export function InlineError({ problem, onAction }: InlineErrorProps): React.ReactNode {
  return (
    <div className="ci-notice" role="alert">
      <Icon name="warning" />
      <div>
        <strong>{problem.title}</strong>
        {problem.message}
        {onAction && problem.actionLabel ? (
          <div>
            <Button size="sm" onClick={onAction}>
              {problem.actionLabel}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
