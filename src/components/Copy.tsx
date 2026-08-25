import { toText } from '../core/path-expr.js'
import { getRuntime } from '../server/runtime.js'
import { CTX_PROP, type FieldComponentProps } from './context.js'
import { markKind } from './kinds.js'
import { editorAttributes, missingFieldValue, resolveField } from './read.js'

export type CopyProps = FieldComponentProps

/**
 * Renders a plain string. In production it emits the text and nothing else —
 * no element, no class, no style. The editing anchor exists only in editor
 * mode, so a visitor's page carries no copy-ink markup at all.
 *
 * Rich text never creeps in here; that is `<Copy.Rich>`, permanently.
 */
async function CopyField(props: CopyProps): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const resolved = await resolveField(runtime, {
    field: props.field,
    ...(props.scope === undefined ? {} : { scope: props.scope }),
    ...(props.locale === undefined ? {} : { locale: props.locale }),
    ...(props[CTX_PROP] === undefined ? {} : { ctx: props[CTX_PROP] }),
  })

  const session = await runtime.editorSession()

  if (!session) {
    if (resolved.missing) {
      return missingFieldValue(runtime.config.missingField, props.field, resolved.scope)
    }
    return toText(resolved.value, props.field)
  }

  // Editor mode: an absent field still needs something to click, so it renders
  // a labelled placeholder the editor stylesheet turns into a dashed box.
  return (
    <span {...editorAttributes(resolved, props.field, 'text')}>
      {resolved.missing ? props.field : toText(resolved.value, props.field)}
    </span>
  )
}

export default markKind(CopyField, 'field')
