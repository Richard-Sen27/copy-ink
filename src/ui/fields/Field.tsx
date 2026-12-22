import { copy } from '../copy.js'
import { Icon } from '../icons.js'

export interface FieldProps {
  id: string
  label: string
  description?: string
  /** Quiet text at the end of the label line, e.g. a character count. */
  note?: string
  required?: boolean
  locked?: boolean
  hideLabel?: boolean
  error?: string | null
  /** `group` for several controls under one name, which a <label> cannot name. */
  as?: 'label' | 'group'
  /** For a control that is not a form element, which a label does not focus by itself. */
  onLabelClick?: () => void
  children: React.ReactNode
}

/** The attributes tying a control to its hint and error; ids match `Field`. */
export function describedBy(
  id: string,
  parts: { hint?: unknown; error?: unknown },
): { 'aria-describedby'?: string; 'aria-invalid'?: true } {
  const ids = [parts.error ? `${id}-error` : '', parts.hint ? `${id}-hint` : ''].filter(Boolean)

  return {
    ...(ids.length > 0 ? { 'aria-describedby': ids.join(' ') } : {}),
    ...(parts.error ? { 'aria-invalid': true } : {}),
  }
}

/** Label, control, hint and error, in that order, for every type of field. */
export function Field(props: FieldProps): React.ReactNode {
  const { id, label, description, note, required, locked, error, as = 'label' } = props
  const hint = locked ? copy.locked : description

  const inner = (
    <>
      <div className={props.hideLabel ? 'ci-field-head ci-sr' : 'ci-field-head'}>
        {as === 'label' ? (
          <label className="ci-field-label" id={`${id}-label`} htmlFor={id} onClick={props.onLabelClick}>
            {label}
          </label>
        ) : (
          <span className="ci-field-label" id={`${id}-label`}>
            {label}
          </span>
        )}
        {locked ? <Icon name="lock" size={13} /> : null}
        {note ?? (required && !locked) ? <span className="ci-field-note">{note ?? copy.required}</span> : null}
      </div>
      {props.children}
      <FieldMessages id={id} hint={hint} error={error} />
    </>
  )

  return as === 'label' ? (
    <div className="ci-field">{inner}</div>
  ) : (
    <div
      className="ci-field"
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={describedBy(id, { hint, error })['aria-describedby']}
    >
      {inner}
    </div>
  )
}

export function FieldMessages(props: { id: string; hint?: string; error?: string | null }): React.ReactNode {
  return (
    <>
      {props.error ? (
        <p className="ci-field-error" id={`${props.id}-error`}>
          <Icon name="warning" size={14} />
          {props.error}
        </p>
      ) : null}
      {props.hint ? (
        <p className="ci-field-hint" id={`${props.id}-hint`}>
          {props.hint}
        </p>
      ) : null}
    </>
  )
}
