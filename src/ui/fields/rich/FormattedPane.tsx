import { useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../../Button.js'
import { copy } from '../../copy.js'
import { describedBy } from '../Field.js'
import type { LinkSpot, TableCommand } from './edit.js'
import { LinkForm } from './LinkForm.js'
import { toolFor, Toolbar, TOOLS, type ToolCommand } from './Toolbar.js'
import { RichView, type Status } from './view.js'

export interface PaneProps {
  readonly id: string
  readonly label: string
  /** With `\n` line endings, whatever the file has. */
  readonly text: string
  readonly onChange: (text: string) => void
  readonly disabled?: boolean
  readonly autoFocus?: boolean
  readonly required?: boolean
  readonly hint?: unknown
  readonly error?: unknown
  readonly onSubmit?: () => void
  /** The switch to the other pane, if there is one. */
  readonly toggle: React.ReactNode
}

export interface FormattedPaneProps extends PaneProps {
  /** Kept while the Markdown is showing, so that undo reaches back past it. */
  readonly hidden: boolean
  readonly cursorAt?: number
  readonly focusRef: React.RefObject<(() => void) | null>
  readonly onUnsupported: () => void
  readonly onSource: () => void
}

const NOTHING: Status = { active: new Set(), inList: false, inTable: false, href: null, canUndo: false, canRedo: false }
const TABLE_TOOLS: readonly TableCommand[] = ['rowBelow', 'columnAfter', 'removeRow', 'removeColumn', 'removeTable']

/** The text the way visitors see it, edited in place. */
export function FormattedPane(props: FormattedPaneProps): React.ReactNode {
  const { id, label, text, disabled, hidden } = props
  const ref = useRef<HTMLDivElement | null>(null)
  const view = useRef<RichView | null>(null)
  const [status, setStatus] = useState(NOTHING)
  const [spot, setSpot] = useState<LinkSpot | null>(null)

  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })

  useLayoutEffect(() => {
    const created = new RichView(ref.current!, {
      source: latest.current.text,
      onChange: (next) => latest.current.onChange(next),
      onStatus: setStatus,
      onUnsupported: () => latest.current.onUnsupported(),
      onSource: () => latest.current.onSource(),
    })
    view.current = created
    latest.current.focusRef.current = () => created.focus()
    if (latest.current.autoFocus && !latest.current.disabled) created.focus(latest.current.cursorAt ?? 0)
    return () => {
      created.destroy()
      view.current = null
    }
  }, [])

  useLayoutEffect(() => {
    if (view.current?.setSource(text) === false) latest.current.onUnsupported()
  }, [text])

  const run = (command: ToolCommand): void => {
    if (command === 'link') setSpot(view.current?.link() ?? null)
    else view.current?.run(command)
  }

  const unavailable = new Set<ToolCommand>()
  if (!status.canUndo) unavailable.add('undo')
  if (!status.canRedo) unavailable.add('redo')

  const context = status.inTable ? (
    <div className="ci-rich-context" role="group" aria-label={copy.rich.tableTools}>
      {TABLE_TOOLS.map((command) => (
        <Button key={command} size="sm" variant="ghost" onClick={() => view.current?.run(command)}>
          {copy.rich[command]}
        </Button>
      ))}
    </div>
  ) : status.inList ? (
    <div className="ci-rich-context" role="group" aria-label={copy.rich.listTools}>
      {(['outdent', 'indent'] as const).map((command) => (
        <Button key={command} size="sm" variant="ghost" onClick={() => view.current?.run(command)}>
          {copy.rich[command]}
        </Button>
      ))}
    </div>
  ) : null

  return (
    <div hidden={hidden} className="ci-rich-formatted">
      <div className="ci-rich-head">
        <div className="ci-rich-bar">
          <Toolbar
            tools={TOOLS}
            label={label}
            controls={id}
            active={status.active}
            unavailable={unavailable}
            disabled={disabled}
            onRun={run}
          />
          {props.toggle}
        </div>

        {spot ? (
          <LinkForm
            id={id}
            target={spot}
            onApply={(words, href) => {
              setSpot(null)
              view.current?.setLink(spot, words, href)
            }}
            onRemove={() => {
              setSpot(null)
              view.current?.removeLink(spot)
            }}
            onCancel={() => {
              setSpot(null)
              view.current?.focus()
            }}
          />
        ) : disabled ? null : (
          <div onMouseDown={(event) => event.preventDefault()}>
            {context}
            {status.href ? (
              <div className="ci-rich-context">
                <span className="ci-rich-address">{status.href}</span>
                <Button size="sm" variant="ghost" onClick={() => run('link')}>
                  {copy.rich.changeLink}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <div
        ref={ref}
        // Two elements with one id would confuse labels while both are there.
        id={hidden ? undefined : id}
        className="ci-prose ci-rich-text"
        role="textbox"
        aria-multiline="true"
        aria-labelledby={`${id}-label`}
        aria-required={props.required}
        aria-disabled={disabled || undefined}
        {...describedBy(id, { hint: props.hint, error: props.error })}
        contentEditable={!disabled}
        suppressContentEditableWarning
        tabIndex={disabled ? undefined : 0}
        spellCheck
        data-placeholder={copy.rich.placeholder}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            props.onSubmit?.()
            return
          }
          const tool = toolFor(event)
          if (!tool || event.defaultPrevented) return
          event.preventDefault()
          run(tool.command)
        }}
      />
    </div>
  )
}
