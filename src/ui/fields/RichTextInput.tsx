import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { RichTextField } from '../../config/index.js'
import { renderMarkdown } from '../../rich/markdown.js'
import { Button, IconButton } from '../Button.js'
import { copy } from '../copy.js'
import type { IconName } from '../icons.js'
import { describedBy, Field } from './Field.js'
import {
  activeCommands,
  applyCommand,
  continueBlock,
  linkAt,
  normaliseAddress,
  removeLink,
  setLink,
  type LinkTarget,
  type RichCommand,
  type TextState,
} from './markdown-commands.js'
import { useAutoGrow } from './simple.js'
import type { InputProps } from './types.js'

interface Tool {
  readonly command: RichCommand | 'link'
  readonly icon?: IconName
  /** Shown instead of an icon. */
  readonly text?: string
  readonly keys: string
  readonly startsGroup?: boolean
}

const TOOLS: readonly Tool[] = [
  { command: 'bold', icon: 'bold', keys: 'B' },
  { command: 'italic', icon: 'italic', keys: 'I' },
  { command: 'link', icon: 'link', keys: 'K' },
  { command: 'heading', text: 'H1', keys: 'Alt+1', startsGroup: true },
  { command: 'subheading', text: 'H2', keys: 'Alt+2' },
  { command: 'bullets', icon: 'list', keys: 'Shift+8', startsGroup: true },
  { command: 'numbers', icon: 'list-ordered', keys: 'Shift+7' },
  { command: 'quote', icon: 'quote', keys: 'Shift+9' },
]

const isApple = (): boolean => /Mac|iP(?:hone|ad|od)/.test(globalThis.navigator?.platform ?? '')

/** By physical key: Shift+8 types a different character on every layout. */
function toolFor(event: React.KeyboardEvent): Tool | null {
  if (!(isApple() ? event.metaKey : event.ctrlKey)) return null
  const pressed = `${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}`
  const key = event.altKey || event.shiftKey ? event.code.replace('Digit', '') : event.key.toUpperCase()
  return TOOLS.find((tool) => tool.keys === pressed + key) ?? null
}

/**
 * Replaces only what differs, through the browser's own editing command. That
 * keeps Ctrl+Z working, which setting `value` from code would wipe.
 */
function typeInto(element: HTMLTextAreaElement, next: TextState): boolean {
  const current = element.value
  let head = 0
  while (head < current.length && head < next.value.length && current[head] === next.value[head]) head += 1

  let tail = 0
  const room = Math.min(current.length, next.value.length) - head
  while (tail < room && current.at(-1 - tail) === next.value.at(-1 - tail)) tail += 1

  element.focus()
  element.setSelectionRange(head, current.length - tail)
  const text = next.value.slice(head, next.value.length - tail)

  try {
    const done = text === '' ? document.execCommand('delete') : document.execCommand('insertText', false, text)
    return done && element.value === next.value
  } catch {
    return false
  }
}

export function RichTextInput(props: InputProps<RichTextField>): React.ReactNode {
  const { id, schema, error, label } = props
  const source = typeof props.value === 'string' ? props.value : ''
  const disabled = props.disabled || props.locked

  // A textarea reports `\n` whatever it was given. Untouched text is never sent
  // back at all; edited text keeps the line endings the file came with.
  const crlf = source.includes('\r\n')
  const text = crlf ? source.replace(/\r\n/g, '\n') : source
  const emit = (value: string): void => props.onChange(crlf ? value.replace(/\n/g, '\r\n') : value)

  const ref = useAutoGrow(text)
  const pending = useRef<{ start: number; end: number } | null>(null)
  const tools = useRef<HTMLDivElement | null>(null)
  const [selection, setSelection] = useState({ start: 0, end: 0 })
  const [view, setView] = useState<'write' | 'preview'>('write')
  const [linkForm, setLinkForm] = useState<{ target: LinkTarget; state: TextState } | null>(null)
  const [stop, setStop] = useState(0)

  const active = useMemo(() => activeCommands({ value: text, ...selection }), [text, selection])

  const read = (): TextState => {
    const element = ref.current!
    return { value: element.value, start: element.selectionStart, end: element.selectionEnd }
  }

  const write = (next: TextState): void => {
    const element = ref.current!
    if (!typeInto(element, next)) emit(next.value)
    element.setSelectionRange(next.start, next.end)
    // React puts the caret at the end when it sets a new value itself.
    pending.current = { start: next.start, end: next.end }
    setSelection({ start: next.start, end: next.end })
  }

  useLayoutEffect(() => {
    if (!pending.current) return
    ref.current?.setSelectionRange(pending.current.start, pending.current.end)
    pending.current = null
  })

  const run = (command: Tool['command']): void => {
    const state = read()
    if (command === 'link') setLinkForm({ target: linkAt(state), state })
    else write(applyCommand(state, command))
  }

  const onToolKeys = (event: React.KeyboardEvent): void => {
    const next = { ArrowRight: stop + 1, ArrowLeft: stop - 1, Home: 0, End: TOOLS.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const index = (next + TOOLS.length) % TOOLS.length
    setStop(index)
    tools.current?.querySelectorAll('button')[index]?.focus()
  }

  const modifier = isApple() ? '⌘' : 'Ctrl+'

  return (
    <Field {...props} description={schema.description} required={schema.required}>
      <div
        className="ci-rich"
        data-view={view}
        data-invalid={error ? '' : undefined}
        data-disabled={disabled ? '' : undefined}
      >
        <div className="ci-rich-bar">
          <div
            ref={tools}
            className="ci-rich-tools"
            role="toolbar"
            aria-label={`${copy.rich.toolbar}: ${label}`}
            aria-controls={id}
            onKeyDown={onToolKeys}
            // Keeps the caret where it is while a button is pressed.
            onMouseDown={(event) => event.preventDefault()}
          >
            {TOOLS.map((tool, index) => {
              const name = copy.rich[tool.command]
              const shared = {
                size: 'sm' as const,
                disabled: disabled || view === 'preview',
                tabIndex: index === stop ? 0 : -1,
                title: `${name} (${modifier}${tool.keys})`,
                'aria-pressed': tool.command === 'link' ? undefined : active.has(tool.command),
                onFocus: () => setStop(index),
                onClick: () => run(tool.command),
              }

              return (
                <div key={tool.command} style={{ display: 'contents' }}>
                  {tool.startsGroup ? <span className="ci-rich-sep" /> : null}
                  {tool.icon ? (
                    <IconButton {...shared} icon={tool.icon} label={name} />
                  ) : (
                    <Button {...shared} variant="ghost" aria-label={name} data-icon-only="">
                      <span aria-hidden="true">{tool.text}</span>
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
          <Button
            className="ci-rich-toggle"
            size="sm"
            variant="ghost"
            onClick={() => {
              setLinkForm(null)
              setView(view === 'write' ? 'preview' : 'write')
            }}
          >
            {view === 'write' ? copy.rich.preview : copy.rich.write}
          </Button>
        </div>

        {linkForm ? (
          <LinkForm
            id={id}
            target={linkForm.target}
            onApply={(words, href) => {
              setLinkForm(null)
              write(setLink(linkForm.state, linkForm.target, words, href))
            }}
            onRemove={() => {
              setLinkForm(null)
              write(removeLink(linkForm.state, linkForm.target))
            }}
            onCancel={() => {
              setLinkForm(null)
              ref.current?.focus()
            }}
          />
        ) : null}

        <div className="ci-rich-panes">
          <textarea
            ref={ref}
            id={id}
            value={text}
            disabled={disabled}
            autoFocus={props.autoFocus}
            aria-required={schema.required}
            {...describedBy(id, { hint: props.locked || schema.description, error })}
            onChange={(event) => emit(event.target.value)}
            onSelect={(event) => {
              const { selectionStart: start, selectionEnd: end } = event.currentTarget
              setSelection((previous) => (previous.start === start && previous.end === end ? previous : { start, end }))
            }}
            onPaste={(event) => {
              // An address pasted over words links the words.
              const pasted = event.clipboardData.getData('text/plain').trim()
              const state = read()
              if (state.start === state.end || !/^https?:\/\/\S+$/i.test(pasted)) return
              const target = linkAt(state)
              if (target.existing || target.text.includes('\n') || /^https?:/i.test(target.text)) return
              event.preventDefault()
              write(setLink(state, target, target.text, pasted))
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return

              const tool = toolFor(event)
              if (tool) {
                event.preventDefault()
                run(tool.command)
                return
              }

              if (event.key !== 'Enter') return
              if (event.metaKey || event.ctrlKey) {
                event.preventDefault()
                props.onSubmit?.()
              } else if (!event.shiftKey) {
                const next = continueBlock(read())
                if (!next) return
                event.preventDefault()
                write(next)
              }
            }}
          />
          <div
            className="ci-prose"
            role="region"
            aria-label={copy.rich.previewLabel(label)}
            tabIndex={0}
            // Following a link would leave the form behind.
            onClick={(event) => {
              if ((event.target as Element).closest('a')) event.preventDefault()
            }}
          >
            {renderMarkdown(text) ?? <p className="ci-prose-empty">{copy.rich.previewEmpty}</p>}
          </div>
        </div>
      </div>
    </Field>
  )
}

interface LinkFormProps {
  id: string
  target: LinkTarget
  onApply: (text: string, href: string) => void
  onRemove: () => void
  onCancel: () => void
}

function LinkForm({ id, target, onApply, onRemove, onCancel }: LinkFormProps): React.ReactNode {
  const [text, setText] = useState(target.text)
  const [href, setHref] = useState(target.href)
  const [problem, setProblem] = useState(false)

  const apply = (): void => {
    const address = normaliseAddress(href)
    if (address === null) setProblem(true)
    else onApply(text, address)
  }

  return (
    <div
      className="ci-link-form"
      role="group"
      aria-label={copy.rich.link}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || (event.target as Element).tagName !== 'INPUT') return
        event.preventDefault()
        apply()
      }}
    >
      <div className="ci-field">
        <label className="ci-field-label" htmlFor={`${id}-link-text`}>
          {copy.rich.linkText}
        </label>
        <input
          id={`${id}-link-text`}
          className="ci-input"
          value={text}
          autoFocus={target.text === ''}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div className="ci-field">
        <label className="ci-field-label" htmlFor={`${id}-link-href`}>
          {copy.rich.linkAddress}
        </label>
        <input
          id={`${id}-link-href`}
          className="ci-input"
          inputMode="url"
          autoCapitalize="none"
          value={href}
          autoFocus={target.text !== ''}
          {...describedBy(`${id}-link`, { error: problem })}
          onChange={(event) => {
            setHref(event.target.value)
            setProblem(false)
          }}
        />
      </div>
      <div className="ci-link-actions">
        <Button variant="primary" onClick={apply}>
          {copy.rich.applyLink}
        </Button>
        {target.existing ? (
          <IconButton icon="trash" label={copy.rich.removeLink} onClick={onRemove} />
        ) : null}
        <IconButton icon="close" label={copy.cancel} onClick={onCancel} />
      </div>
      {problem ? (
        <p className="ci-field-error" id={`${id}-link-error`} role="alert">
          {copy.rich.badLink}
        </p>
      ) : null}
    </div>
  )
}
