import { useRef, useState } from 'react'
import type { RichTextField } from '../../config/index.js'
import { Button } from '../Button.js'
import { copy } from '../copy.js'
import { Field } from './Field.js'
import { FormattedPane } from './rich/FormattedPane.js'
import { MarkdownPane } from './rich/MarkdownPane.js'
import { canEdit } from './rich/view.js'
import type { InputProps } from './types.js'

/**
 * Both ways of editing deal in `\n`. This puts a change into the original
 * without touching the line endings around it, even where they are mixed.
 */
export function spliceText(source: string, next: string): string {
  const units = source.match(/\r\n|\r|[^\r]/gs) ?? []
  const seen = units.map((unit) => (unit[0] === '\r' ? '\n' : unit))
  let head = 0
  while (head < seen.length && head < next.length && seen[head] === next[head]) head += 1
  let tail = 0
  const room = Math.min(seen.length, next.length) - head
  while (tail < room && seen.at(-1 - tail) === next.at(-1 - tail)) tail += 1

  const middle = next.slice(head, next.length - tail)
  const ending = source.includes('\r\n') ? '\r\n' : '\n'
  return units.slice(0, head).join('') + middle.replace(/\n/g, ending) + units.slice(units.length - tail).join('')
}

export function RichTextInput(props: InputProps<RichTextField>): React.ReactNode {
  const { id, schema, error, label } = props
  const source = typeof props.value === 'string' ? props.value : ''
  const disabled = props.disabled || props.locked
  const text = source.replace(/\r\n?/g, '\n')

  // Decided once. Some texts and browsers only allow for the Markdown.
  const [formattable, setFormattable] = useState(() => canEdit(text))
  const [view, setView] = useState<'formatted' | 'markdown'>('formatted')
  const [switched, setSwitched] = useState(false)
  const formatted = formattable && view === 'formatted'
  const focus = useRef<(() => void) | null>(null)

  const show = (next: typeof view): void => {
    if (next === 'formatted' && !canEdit(text)) return setFormattable(false)
    setSwitched(true)
    setView(next)
  }

  const pane = {
    id,
    label,
    text,
    disabled,
    required: schema.required,
    hint: props.locked || schema.description,
    error,
    onSubmit: props.onSubmit,
    onChange: (next: string) => props.onChange(spliceText(source, next)),
    toggle: formattable ? (
      <Button
        className="ci-rich-toggle"
        size="sm"
        variant="ghost"
        title={formatted ? copy.rich.sourceHint : undefined}
        onClick={() => show(formatted ? 'markdown' : 'formatted')}
      >
        {formatted ? copy.rich.source : copy.rich.formatted}
      </Button>
    ) : null,
  }

  return (
    <Field {...props} description={schema.description} required={schema.required} onLabelClick={formatted ? () => focus.current?.() : undefined}>
      <div
        className="ci-rich"
        data-view={formatted ? 'formatted' : 'markdown'}
        data-invalid={error ? '' : undefined}
        data-disabled={disabled ? '' : undefined}
      >
        {formattable ? (
          <FormattedPane
            {...pane}
            hidden={!formatted}
            autoFocus={props.autoFocus}
            cursorAt={props.cursorAt}
            focusRef={focus}
            onUnsupported={() => setFormattable(false)}
            onSource={() => show('markdown')}
          />
        ) : null}
        {formatted ? null : <MarkdownPane {...pane} autoFocus={switched || props.autoFocus} />}
      </div>
    </Field>
  )
}
