import { useLayoutEffect, useRef, useState } from 'react'
import type { BooleanField, DateField, NumberField, SelectField, TextField } from '../../config/index.js'
import { coerceValue, optionsOf } from '../../core/fields.js'
import { copy } from '../copy.js'
import { Icon } from '../icons.js'
import { describedBy, Field, FieldMessages } from './Field.js'
import type { InputProps } from './types.js'

function asText(value: unknown): string {
  return value === null || value === undefined || typeof value === 'object' ? '' : String(value)
}

/** Grows a textarea with its text where `field-sizing: content` is missing. */
export function useAutoGrow(value: string): React.RefObject<HTMLTextAreaElement | null> {
  const ref = useRef<HTMLTextAreaElement | null>(null)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element || globalThis.CSS?.supports?.('field-sizing', 'content')) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`
  }, [value])

  return ref
}

/**
 * Always a textarea, so a long headline wraps instead of scrolling out of sight
 * in a one-line box. A single-line field simply never gets a line break.
 */
export function TextInput(props: InputProps<TextField>): React.ReactNode {
  const { id, schema, error } = props
  const value = asText(props.value)
  const ref = useAutoGrow(value)
  const { maxLength, multiline } = schema

  return (
    <Field
      {...props}
      description={schema.description}
      required={schema.required}
      // A count from the first letter is noise; near the limit it is news.
      note={maxLength !== undefined && value.length >= maxLength * 0.8 ? copy.characters(value.length, maxLength) : undefined}
    >
      <textarea
        ref={ref}
        id={id}
        className="ci-input"
        rows={multiline ? 3 : 1}
        data-multiline={multiline ? '' : undefined}
        value={value}
        disabled={props.disabled || props.locked}
        autoFocus={props.autoFocus}
        aria-required={schema.required}
        {...describedBy(id, { hint: props.locked || schema.description, error })}
        onChange={(event) =>
          props.onChange(multiline ? event.target.value : event.target.value.replace(/\s*[\r\n]+\s*/g, ' '))
        }
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          if (multiline && !event.metaKey && !event.ctrlKey) return
          event.preventDefault()
          props.onSubmit?.()
        }}
      />
    </Field>
  )
}

/**
 * A text box rather than `type="number"`, which changes the value when someone
 * scrolls past it and reports half-typed input as empty.
 */
export function NumberInput(props: InputProps<NumberField>): React.ReactNode {
  const { id, schema, error, value } = props
  const [text, setText] = useState(() => asText(value))

  // `1,5` is how much of the world writes it.
  const parse = (input: string): ReturnType<typeof coerceValue> =>
    coerceValue(schema, /^\s*-?\d*,\d+\s*$/.test(input) ? input.replace(',', '.') : input)

  // Keep "1." and "1,50" as typed, but follow a value changed from outside.
  const shown = parse(text) === (value ?? null) ? text : asText(value)

  return (
    <Field {...props} description={schema.description} required={schema.required}>
      <input
        id={id}
        className="ci-input"
        type="text"
        inputMode={schema.min !== undefined && schema.min >= 0 ? 'decimal' : 'text'}
        data-number=""
        autoComplete="off"
        value={shown}
        disabled={props.disabled || props.locked}
        autoFocus={props.autoFocus}
        aria-required={schema.required}
        {...describedBy(id, { hint: props.locked || schema.description, error })}
        onChange={(event) => {
          setText(event.target.value)
          props.onChange(parse(event.target.value))
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') props.onSubmit?.()
        }}
      />
    </Field>
  )
}

export function DateInput(props: InputProps<DateField>): React.ReactNode {
  const { id, schema, error } = props
  const value = asText(props.value)

  return (
    <Field {...props} description={schema.description} required={schema.required}>
      <input
        id={id}
        className="ci-input"
        type="date"
        value={value.slice(0, 10)}
        disabled={props.disabled || props.locked}
        autoFocus={props.autoFocus}
        aria-required={schema.required}
        {...describedBy(id, { hint: props.locked || schema.description, error })}
        onChange={(event) => {
          const day = event.target.value
          // A time of day after the date is the developer's; it stays.
          props.onChange(day === '' ? '' : day + value.slice(10))
        }}
      />
    </Field>
  )
}

export function BooleanInput(props: InputProps<BooleanField>): React.ReactNode {
  const { id, schema, error, label } = props
  const checked = props.value === true
  const hint = props.locked ? copy.locked : schema.description

  return (
    <div className="ci-field">
      <div className="ci-switch-row">
        <button
          type="button"
          id={id}
          className="ci-switch"
          role="switch"
          aria-checked={checked}
          disabled={props.disabled || props.locked}
          autoFocus={props.autoFocus}
          {...describedBy(id, { hint, error })}
          onClick={() => props.onChange(!checked)}
        />
        <label className="ci-field-label" htmlFor={id}>
          {label}
        </label>
        {props.locked ? <Icon name="lock" size={13} /> : null}
      </div>
      <FieldMessages id={id} hint={hint} error={error} />
    </div>
  )
}

export function SelectInput(props: InputProps<SelectField>): React.ReactNode {
  const { id, schema, error } = props
  const disabled = props.disabled || props.locked
  const chosen = Array.isArray(props.value) ? props.value.map(asText) : [asText(props.value)].filter(Boolean)
  const known = optionsOf(schema)

  // A value the developer has since removed must stay visible, or saving the
  // form would quietly pick something else.
  const options = [
    ...known,
    ...chosen
      .filter((value) => !known.some((option) => option.value === value))
      .map((value) => ({ value, label: copy.unavailableOption(value) })),
  ]

  if (schema.multiple) {
    return (
      <Field {...props} as="group" description={schema.description} required={schema.required}>
        <div className="ci-options">
          {options.map((option, index) => (
            <label key={option.value} className="ci-option">
              <input
                type="checkbox"
                checked={chosen.includes(option.value)}
                disabled={disabled}
                autoFocus={props.autoFocus && index === 0}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                onChange={(event) =>
                  // In the order the options are listed, not the order clicked.
                  props.onChange(
                    options
                      .map((entry) => entry.value)
                      .filter((value) => (value === option.value ? event.target.checked : chosen.includes(value))),
                  )
                }
              />
              {option.label}
            </label>
          ))}
        </div>
      </Field>
    )
  }

  const value = chosen[0] ?? ''

  return (
    <Field {...props} description={schema.description} required={schema.required}>
      <div className="ci-select">
        <select
          id={id}
          className="ci-input"
          value={value}
          disabled={disabled}
          autoFocus={props.autoFocus}
          aria-required={schema.required}
          {...describedBy(id, { hint: props.locked || schema.description, error })}
          onChange={(event) => props.onChange(event.target.value)}
        >
          {!schema.required || value === '' ? <option value="">{copy.choose}</option> : null}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Icon name="chevron-down" />
      </div>
    </Field>
  )
}
