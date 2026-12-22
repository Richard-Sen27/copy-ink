import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FieldSchema, ListField } from '../../config/index.js'
import {
  emptyValue,
  isRecord,
  itemSchemaOf,
  labelFor,
  previewValue,
  validateValue,
  type FieldValue,
} from '../../core/fields.js'
import { markdownToPlainText } from '../../rich/markdown.js'
import { Button, IconButton } from '../Button.js'
import { Tag } from '../basics.js'
import { copy } from '../copy.js'
import { Icon } from '../icons.js'
import { Menu } from '../Menu.js'
import { useToast } from '../Toast.js'
import { Field } from './Field.js'
import { FieldInput } from './FieldInput.js'
import type { InputProps } from './types.js'

const EMPTY: readonly FieldValue[] = []

function lowerFirst(text: string): string {
  // "CTA" stays "CTA"; "Link" becomes "link" mid-sentence.
  return /^\p{Lu}\p{Ll}/u.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text
}

export function moveEntry<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

/** What a collapsed row is called: its first words, or its place in the list. */
function titleOf(entry: FieldValue | undefined, schema: ListField): string {
  const item = itemSchemaOf(schema)
  if (item.kind === 'value') return previewValue(entry, item.schema)
  if (!isRecord(entry)) return ''

  for (const [key, field] of Object.entries(item.fields)) {
    if (field.type === 'boolean' || field.type === 'image') continue
    const value = entry[key]
    const text = field.type === 'richtext' && typeof value === 'string' ? markdownToPlainText(value) : previewValue(value, field)
    if (text !== '') return text
  }

  return previewValue(entry)
}

interface Drag {
  readonly from: number
  readonly to: number
  readonly offset: number
  readonly height: number
}

type Part = 'up' | 'down' | 'main' | 'add' | 'field'

export function ListInput(props: InputProps<ListField>): React.ReactNode {
  const { id, schema, context, error } = props
  const toast = useToast()
  const value = Array.isArray(props.value) ? (props.value as readonly FieldValue[]) : EMPTY
  const item = itemSchemaOf(schema)
  const noun = schema.itemLabel ?? copy.list.entry
  const locked = props.disabled || props.locked

  // Entries have no identity of their own. Without one, React would reuse row 2
  // for what moved up from row 3, along with its focus and open state.
  const nextKey = useRef(0)
  const [keys, setKeys] = useState<readonly number[]>(() => value.map(() => nextKey.current++))
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set())

  if (keys.length !== value.length) {
    setKeys(value.map((_, index) => keys[index] ?? nextKey.current++))
  }

  // Undo can come seconds later, and an image finishes reading in its own time;
  // both have to build on the list as it is then.
  const latest = useRef({ value, keys, onChange: props.onChange })
  latest.current = { value, keys, onChange: props.onChange }

  const update = (nextValue: readonly FieldValue[], nextKeys: readonly number[]): void => {
    latest.current = { ...latest.current, value: nextValue, keys: nextKeys }
    setKeys(nextKeys)
    latest.current.onChange(nextValue)
  }

  const rows = useRef<HTMLOListElement | null>(null)
  const add = useRef<HTMLButtonElement | null>(null)
  const focusNext = useRef<{ index: number; part: Part } | null>(null)

  // Moving a node in the document drops its focus, so it is put back after.
  useLayoutEffect(() => {
    const target = focusNext.current
    if (!target) return
    focusNext.current = null

    const row = rows.current?.children[target.index]
    const part = row?.querySelector<HTMLElement>(
      // Someone who adds an entry wants to fill it in.
      target.part === 'field' ? '.ci-row-body :is(textarea, input, select)' : `[data-part="${target.part}"]`,
    )
    const visible = part && (typeof part.checkVisibility !== 'function' || part.checkVisibility())
    const fallback = row?.querySelector<HTMLElement>('[data-part="main"], textarea, input, select, .ci-row-main button')
    ;((visible ? part : fallback) ?? add.current)?.focus()
  })

  const undoToast = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (undoToast.current !== null) toast.dismiss(undoToast.current)
    },
    [toast],
  )

  const nameOf = (index: number): string => titleOf(latest.current.value[index], schema) || `${noun} ${index + 1}`

  const insert = (index: number, entry: FieldValue): void => {
    const { value: current, keys: currentKeys } = latest.current
    const key = nextKey.current++
    update(
      [...current.slice(0, index), entry, ...current.slice(index)],
      [...currentKeys.slice(0, index), key, ...currentKeys.slice(index)],
    )
    setExpanded((previous) => new Set(previous).add(key))
    focusNext.current = { index, part: 'field' }
  }

  const append = (): void => {
    insert(
      latest.current.value.length,
      item.kind === 'value'
        ? emptyValue(item.schema)
        : Object.fromEntries(Object.entries(item.fields).map(([key, field]) => [key, emptyValue(field)])),
    )
  }

  const move = (from: number, to: number, part: Part): void => {
    const { value: current, keys: currentKeys } = latest.current
    if (to < 0 || to >= current.length || from === to) return
    const name = nameOf(from)
    update(moveEntry(current, from, to), moveEntry(currentKeys, from, to))
    focusNext.current = { index: to, part }
    toast.announce(copy.list.moved(name, to + 1, current.length))
  }

  const remove = (index: number): void => {
    const { value: current, keys: currentKeys } = latest.current
    const entry = current[index]!
    const key = currentKeys[index]!
    const name = nameOf(index)

    update(
      current.filter((_, at) => at !== index),
      currentKeys.filter((_, at) => at !== index),
    )
    focusNext.current = { index: Math.min(index, current.length - 2), part: 'main' }

    if (undoToast.current !== null) toast.dismiss(undoToast.current)
    undoToast.current = toast.show({
      message: copy.list.removed(name),
      action: {
        label: copy.undo,
        onSelect: () => {
          const now = latest.current
          const at = Math.min(index, now.value.length)
          update(
            [...now.value.slice(0, at), entry, ...now.value.slice(at)],
            [...now.keys.slice(0, at), key, ...now.keys.slice(at)],
          )
          focusNext.current = { index: at, part: 'main' }
        },
      },
    })
  }

  const change = (key: number, entry: FieldValue): void => {
    const index = latest.current.keys.indexOf(key)
    if (index === -1) return
    update(
      latest.current.value.map((existing, at) => (at === index ? entry : existing)),
      latest.current.keys,
    )
  }

  const [drag, setDrag] = useState<Drag | null>(null)

  const startDrag = (event: React.PointerEvent, from: number): void => {
    if (event.button !== 0) return
    event.preventDefault()

    const boxes = [...rows.current!.children].map((row) => row.getBoundingClientRect())
    const own = boxes[from]!
    const originY = event.clientY
    let to = from

    // On the document, not the handle: the pointer leaves the handle at once.
    const root = document
    const onMove = (moved: PointerEvent): void => {
      const offset = moved.clientY - originY
      const centre = own.top + own.height / 2 + offset
      to = from
      while (to > 0 && centre < boxes[to - 1]!.top + boxes[to - 1]!.height / 2) to -= 1
      while (to < boxes.length - 1 && centre > boxes[to + 1]!.top + boxes[to + 1]!.height / 2) to += 1
      setDrag({ from, to, offset, height: own.height })
    }
    const finish = (commit: boolean): void => {
      root.removeEventListener('pointermove', onMove)
      root.removeEventListener('pointerup', onUp)
      root.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey, true)
      setDrag(null)
      if (commit) move(from, to, 'main')
    }
    const onUp = (): void => finish(true)
    const onCancel = (): void => finish(false)
    // On the window, to come before the dialog around the list closes on Escape.
    const onKey = (pressed: KeyboardEvent): void => {
      if (pressed.key !== 'Escape') return
      pressed.stopImmediatePropagation()
      pressed.preventDefault()
      finish(false)
    }

    root.addEventListener('pointermove', onMove)
    root.addEventListener('pointerup', onUp)
    root.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey, true)
  }

  const shiftOf = (index: number): number => {
    if (!drag) return 0
    if (index === drag.from) return drag.offset
    if (index > drag.from && index <= drag.to) return -drag.height
    if (index < drag.from && index >= drag.to) return drag.height
    return 0
  }

  const full = schema.max !== undefined && value.length >= schema.max
  const atMinimum = schema.min !== undefined && value.length <= schema.min
  const problemOf = (field: FieldSchema, entry: unknown): string | null => (error ? validateValue(field, entry) : null)

  return (
    <Field {...props} as="group" description={schema.description} required={schema.required}>
      <div className="ci-list">
        <ol className="ci-rows" ref={rows}>
          {value.map((entry, index) => {
            const key = keys[index] ?? -1 - index
            const name = nameOf(index)
            const title = titleOf(entry, schema)
            const rowId = `${id}-${key}`
            const fields = item.kind === 'group' ? Object.entries(item.fields) : []
            const record = isRecord(entry) ? (entry as Record<string, FieldValue>) : {}
            const broken = fields.some(([field, itemSchema]) => problemOf(itemSchema, record[field]) !== null)
            const open = expanded.has(key)
            const shift = shiftOf(index)
            const last = value.length - 1

            const actions = locked ? null : (
              <>
                <IconButton
                  className="ci-row-move"
                  icon="arrow-up"
                  label={copy.list.named(copy.list.moveUp, name)}
                  title={copy.list.moveUp}
                  data-part="up"
                  aria-disabled={index === 0}
                  onClick={() => move(index, index - 1, 'up')}
                />
                <IconButton
                  className="ci-row-move"
                  icon="arrow-down"
                  label={copy.list.named(copy.list.moveDown, name)}
                  title={copy.list.moveDown}
                  data-part="down"
                  aria-disabled={index === last}
                  onClick={() => move(index, index + 1, 'down')}
                />
                <Menu
                  label={copy.list.more(name)}
                  items={[
                    {
                      label: copy.list.moveUp,
                      icon: 'arrow-up',
                      disabled: index === 0,
                      onSelect: () => move(index, index - 1, 'main'),
                    },
                    {
                      label: copy.list.moveDown,
                      icon: 'arrow-down',
                      disabled: index === last,
                      onSelect: () => move(index, index + 1, 'main'),
                    },
                    {
                      label: copy.list.duplicate,
                      icon: 'copy',
                      disabled: full,
                      onSelect: () => insert(index + 1, latest.current.value[index]!),
                    },
                    {
                      label: copy.list.remove,
                      icon: 'trash',
                      danger: true,
                      separated: true,
                      disabled: atMinimum,
                      onSelect: () => remove(index),
                    },
                  ]}
                />
              </>
            )

            const grip = (
              <span
                className="ci-grip"
                data-off={locked || value.length < 2 ? '' : undefined}
                // Pointer only: the arrow buttons and the menu do the same by keyboard.
                aria-hidden="true"
                onPointerDown={(event) => startDrag(event, index)}
              >
                <Icon name="grip" />
              </span>
            )

            return (
              <li
                key={key}
                className="ci-row"
                data-value-row={item.kind === 'value' ? '' : undefined}
                data-dragging={drag?.from === index ? '' : undefined}
                data-shifting={drag && drag.from !== index ? '' : undefined}
                style={shift === 0 ? undefined : { transform: `translateY(${shift}px)` }}
              >
                <div className="ci-row-head">
                  {grip}
                  <div className="ci-row-main">
                    {item.kind === 'value' ? (
                      <FieldInput
                        id={rowId}
                        schema={item.schema}
                        value={entry}
                        label={`${noun} ${index + 1}`}
                        hideLabel
                        context={context}
                        disabled={locked}
                        error={problemOf({ ...item.schema, required: true }, entry)}
                        onChange={(next) => change(key, next)}
                        // Enter walks on to the next entry, as in any list.
                        onSubmit={() => {
                          if (full || latest.current.value.at(index) === '') return
                          if (index === last) append()
                          else rows.current?.children[index + 1]?.querySelector<HTMLElement>('textarea, input')?.focus()
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="ci-row-toggle"
                        data-part="main"
                        aria-expanded={open}
                        aria-controls={open ? `${rowId}-body` : undefined}
                        onClick={() =>
                          setExpanded((previous) => {
                            const next = new Set(previous)
                            if (!next.delete(key)) next.add(key)
                            return next
                          })
                        }
                      >
                        <Icon name="chevron-right" size={14} />
                        <span className="ci-row-title" data-blank={title === '' ? '' : undefined}>
                          {name}
                        </span>
                        {broken ? <Tag tone="danger">{copy.list.needsAttention}</Tag> : null}
                      </button>
                    )}
                  </div>
                  {actions}
                </div>

                {open && item.kind === 'group' ? (
                  <div className="ci-row-body" id={`${rowId}-body`}>
                    {fields.map(([field, itemSchema]) => (
                      <FieldInput
                        key={field}
                        id={`${rowId}-${field}`}
                        schema={itemSchema}
                        value={record[field]}
                        label={labelFor(field, itemSchema)}
                        context={context}
                        disabled={locked}
                        locked={itemSchema.editable === false || undefined}
                        error={problemOf(itemSchema, record[field])}
                        onChange={(next) => {
                          const at = latest.current.keys.indexOf(key)
                          const current = latest.current.value[at]
                          change(key, { ...(isRecord(current) ? (current as Record<string, FieldValue>) : {}), [field]: next })
                        }}
                      />
                    ))}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ol>

        {value.length === 0 ? <p className="ci-field-hint">{copy.list.empty}</p> : null}

        {locked ? null : (
          <div className="ci-list-foot">
            <Button ref={add} id={id} size="sm" icon="plus" disabled={full} onClick={append}>
              {copy.list.add(lowerFirst(noun))}
            </Button>
            {full ? (
              <p className="ci-field-hint">{copy.list.atMost(schema.max!)}</p>
            ) : atMinimum && schema.min! > 0 ? (
              <p className="ci-field-hint">{copy.list.atLeast(schema.min!)}</p>
            ) : null}
          </div>
        )}
      </div>
    </Field>
  )
}
