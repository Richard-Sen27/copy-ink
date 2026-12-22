import { useRef, useState } from 'react'
import { Button, IconButton } from '../../Button.js'
import { copy } from '../../copy.js'
import type { IconName } from '../../icons.js'

export type ToolCommand =
  | 'bold'
  | 'italic'
  | 'code'
  | 'link'
  | 'heading'
  | 'subheading'
  | 'bullets'
  | 'numbers'
  | 'quote'
  | 'table'
  | 'undo'
  | 'redo'

export interface Tool {
  readonly command: ToolCommand
  readonly icon?: IconName
  /** Shown instead of an icon. */
  readonly text?: string
  readonly keys?: string
  readonly startsGroup?: boolean
}

export const TOOLS: readonly Tool[] = [
  { command: 'bold', icon: 'bold', keys: 'B' },
  { command: 'italic', icon: 'italic', keys: 'I' },
  { command: 'link', icon: 'link', keys: 'K' },
  { command: 'heading', text: copy.rich.heading, keys: 'Alt+1', startsGroup: true },
  { command: 'subheading', text: copy.rich.subheading, keys: 'Alt+2' },
  { command: 'bullets', icon: 'list', keys: 'Shift+8', startsGroup: true },
  { command: 'numbers', icon: 'list-ordered', keys: 'Shift+7' },
  { command: 'quote', icon: 'quote', keys: 'Shift+9' },
  { command: 'table', icon: 'table', startsGroup: true },
  { command: 'code', icon: 'code', keys: 'E' },
  { command: 'undo', icon: 'undo', keys: 'Z', startsGroup: true },
  { command: 'redo', icon: 'redo', keys: 'Shift+Z' },
]

const PLAIN: readonly ToolCommand[] = ['undo', 'redo', 'table', 'link']

export const isApple = (): boolean => /Mac|iP(?:hone|ad|od)/.test(globalThis.navigator?.platform ?? '')

/** By physical key: Shift+8 types a different character on every layout. */
export function toolFor(event: React.KeyboardEvent, tools: readonly Tool[] = TOOLS): Tool | null {
  if (!(isApple() ? event.metaKey : event.ctrlKey)) return null
  const pressed = `${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}`
  const key = event.altKey || event.shiftKey ? event.code.replace(/^(?:Digit|Key)/, '') : event.key.toUpperCase()
  return tools.find((tool) => tool.keys === pressed + key) ?? null
}

export interface ToolbarProps {
  readonly tools: readonly Tool[]
  readonly label: string
  readonly controls: string
  readonly active: ReadonlySet<string>
  readonly disabled?: boolean
  readonly unavailable?: ReadonlySet<ToolCommand>
  readonly onRun: (command: ToolCommand) => void
}

/** One stop for the Tab key, arrows from there on. */
export function Toolbar(props: ToolbarProps): React.ReactNode {
  const { tools, active } = props
  const ref = useRef<HTMLDivElement | null>(null)
  const [stop, setStop] = useState(0)
  const modifier = isApple() ? '⌘' : 'Ctrl+'

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const next = { ArrowRight: stop + 1, ArrowLeft: stop - 1, Home: 0, End: tools.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const index = (next + tools.length) % tools.length
    setStop(index)
    ref.current?.querySelectorAll('button')[index]?.focus()
  }

  return (
    <div
      ref={ref}
      className="ci-rich-tools"
      role="toolbar"
      aria-label={`${copy.rich.toolbar}: ${props.label}`}
      aria-controls={props.controls}
      onKeyDown={onKeyDown}
      // Keeps the caret where it is while a button is pressed.
      onMouseDown={(event) => event.preventDefault()}
    >
      {tools.map((tool, index) => {
        const name = copy.rich[tool.command]
        const shared = {
          size: 'sm' as const,
          disabled: props.disabled,
          'aria-disabled': props.unavailable?.has(tool.command) || undefined,
          tabIndex: index === stop ? 0 : -1,
          title: tool.keys ? `${name} (${modifier}${tool.keys})` : name,
          'aria-pressed': PLAIN.includes(tool.command) ? undefined : active.has(tool.command),
          onFocus: () => setStop(index),
          onClick: () => props.onRun(tool.command),
        }

        return (
          <div key={tool.command} style={{ display: 'contents' }} data-tool={tool.command}>
            {tool.startsGroup ? <span className="ci-rich-sep" /> : null}
            {tool.icon ? (
              <IconButton {...shared} icon={tool.icon} label={name} />
            ) : (
              <Button {...shared} variant="ghost" aria-label={name} data-words="">
                <span aria-hidden="true">{tool.text}</span>
              </Button>
            )}
          </div>
        )
      })}
    </div>
  )
}
