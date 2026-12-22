import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { renderMarkdown } from '../../../rich/markdown.js'
import { copy } from '../../copy.js'
import { describedBy } from '../Field.js'
import {
  activeCommands,
  applyCommand,
  continueBlock,
  linkAt,
  removeLink,
  setLink,
  type LinkTarget,
  type TextState,
} from '../markdown-commands.js'
import { useAutoGrow } from '../simple.js'
import { LinkForm } from './LinkForm.js'
import type { PaneProps } from './FormattedPane.js'
import { toolFor, Toolbar, TOOLS, type ToolCommand } from './Toolbar.js'

const MARKDOWN_TOOLS = TOOLS.filter(({ command }) => !['table', 'code', 'undo', 'redo'].includes(command))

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

/** The text as it is stored, for whoever prefers that, with what becomes of it next to it. */
export function MarkdownPane(props: PaneProps): React.ReactNode {
  const { id, text, disabled, label } = props
  const ref = useAutoGrow(text)
  const pending = useRef<{ start: number; end: number } | null>(null)
  const [selection, setSelection] = useState({ start: 0, end: 0 })
  const [linkForm, setLinkForm] = useState<{ target: LinkTarget; state: TextState } | null>(null)
  const active = useMemo(() => activeCommands({ value: text, ...selection }), [text, selection])

  const read = (): TextState => {
    const element = ref.current!
    return { value: element.value, start: element.selectionStart, end: element.selectionEnd }
  }

  const write = (next: TextState): void => {
    const element = ref.current!
    if (!typeInto(element, next)) props.onChange(next.value)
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

  const run = (command: ToolCommand): void => {
    const state = read()
    if (command === 'link') setLinkForm({ target: linkAt(state), state })
    else write(applyCommand(state, command as Parameters<typeof applyCommand>[1]))
  }

  return (
    <>
      <div className="ci-rich-head">
        <div className="ci-rich-bar">
          <Toolbar tools={MARKDOWN_TOOLS} label={label} controls={id} active={active} disabled={disabled} onRun={run} />
          {props.toggle}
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
      </div>

      <div className="ci-rich-panes">
        <textarea
          ref={ref}
          id={id}
          value={text}
          disabled={disabled}
          autoFocus={props.autoFocus}
          aria-required={props.required}
          {...describedBy(id, { hint: props.hint, error: props.error })}
          onChange={(event) => props.onChange(event.target.value)}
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

            const tool = toolFor(event, MARKDOWN_TOOLS)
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
    </>
  )
}
