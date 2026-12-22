import { isCopyInkError } from '../core/errors.js'
import { toText } from '../core/path-expr.js'
import { getRuntime } from '../server/runtime.js'
import type { KnownField, KnownScope, ValueOf } from '../types/registry.js'
import { CTX_PROP, type FieldComponentProps } from './context.js'
import { markKind } from './kinds.js'
import { editorAttributes, missingFieldValue, reportMisuse, resolveField, type ResolvedField } from './read.js'

/** Turns a stored value into the text on the page. Never called without a value. */
export type CopyFormat<Value> = (value: Value, info: { readonly locale: string }) => string

export interface CopyProps<
  Field extends KnownField = KnownField,
  Scope extends KnownScope | undefined = KnownScope | undefined,
> extends Omit<FieldComponentProps, 'field' | 'scope'> {
  field: Field
  scope?: Scope
  /**
   * For a date, a price, an option's label: what a visitor reads, while an
   * editor who clicks it still changes the value behind it.
   */
  format?: CopyFormat<ValueOf<Field, Scope>>
}

/** Null for an image, a list or a namespace, none of which have a text form. */
function textOf(value: unknown, field: string): string | null {
  try {
    return toText(value, field)
  } catch (cause) {
    if (isCopyInkError(cause)) return reportMisuse(cause)
    throw cause
  }
}

/**
 * A value the formatter chokes on — a date somebody mistyped — is content, and
 * content must not take the page down for a client, nor for whoever is fixing it.
 */
function formatted(
  format: CopyFormat<never>,
  resolved: ResolvedField,
  field: string,
  editing: boolean,
): string | null {
  try {
    return String(format(resolved.value as never, { locale: resolved.requestedLocale }))
  } catch (cause) {
    if (process.env.NODE_ENV !== 'production' && !editing) throw cause
    console.error('[copy-ink]', `The format of "${field}" failed:`, cause)
    return ['string', 'number', 'boolean'].includes(typeof resolved.value) ? String(resolved.value) : null
  }
}

/** A formatted list is one line of text on the page, and still a list to edit. */
function isList(resolved: ResolvedField): boolean {
  const { schema, value } = resolved
  return Array.isArray(value) || schema?.type === 'list' || (schema?.type === 'select' && schema.multiple === true)
}

/**
 * Renders a plain string. In production it emits the text and nothing else —
 * no element, no class, no style. The editing anchor exists only in editor
 * mode, so a visitor's page carries no copy-ink markup at all.
 *
 * Rich text never creeps in here; that is `<Copy.Rich>`, permanently.
 */
async function CopyField<
  const Field extends KnownField,
  const Scope extends KnownScope | undefined = undefined,
>(props: CopyProps<Field, Scope>): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const resolved = await resolveField(runtime, {
    field: props.field,
    ...(props.scope === undefined ? {} : { scope: props.scope }),
    ...(props.locale === undefined ? {} : { locale: props.locale }),
    ...(props[CTX_PROP] === undefined ? {} : { ctx: props[CTX_PROP] }),
  })

  const session = await runtime.editorSession()
  const { format } = props
  const textFor = (): string | null =>
    format
      ? formatted(format as CopyFormat<never>, resolved, props.field, session !== null)
      : textOf(resolved.value, props.field)

  if (!session) {
    if (resolved.missing) {
      return missingFieldValue(runtime.config.missingField, props.field, resolved.scope)
    }
    return textFor()
  }

  const text = resolved.missing ? props.field : textFor()

  // A text anchor here would let a client type over an image or a list.
  if (text === null) return null

  // Editor mode: an absent field still needs something to click, so it renders
  // a labelled placeholder the editor stylesheet turns into a dashed box.
  return (
    <span {...editorAttributes(resolved, props.field, format && isList(resolved) ? 'list' : 'text', format !== undefined)}>
      {text}
    </span>
  )
}

export default markKind(CopyField, 'field')
