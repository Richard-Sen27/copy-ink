import { renderMarkdown } from '../rich/markdown.js'
import { getRuntime } from '../server/runtime.js'
import { CTX_PROP, type FieldComponentProps } from './context.js'
import { markKind } from './kinds.js'
import { editorAttributes, resolveField } from './read.js'

export type CopyRichProps = FieldComponentProps

/**
 * The one exception to plain-text output. Content is stored as Markdown and
 * rendered through a strict allowlist straight to React elements — a client
 * writing a blog post cannot work with plain text.
 */
async function CopyRich(props: CopyRichProps): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const resolved = await resolveField(runtime, {
    field: props.field,
    ...(props.scope === undefined ? {} : { scope: props.scope }),
    ...(props.locale === undefined ? {} : { locale: props.locale }),
    ...(props[CTX_PROP] === undefined ? {} : { ctx: props[CTX_PROP] }),
  })

  const source = typeof resolved.value === 'string' ? resolved.value : ''
  const session = await runtime.editorSession()

  if (!session) return renderMarkdown(source)

  return (
    <div {...editorAttributes(resolved, props.field, 'rich')}>
      {resolved.missing || source.trim() === '' ? props.field : renderMarkdown(source)}
    </div>
  )
}

export default markKind(CopyRich, 'rich')
