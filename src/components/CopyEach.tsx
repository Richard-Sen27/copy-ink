import { cloneElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react'
import { CopyInkError } from '../core/errors.js'
import { isRecord } from '../core/fields.js'
import { isImageNode, resolveImage, type ImageNode } from '../core/images.js'
import { isMissingValue } from '../core/path-expr.js'
import { getRuntime } from '../server/runtime.js'
import type { KnownField, KnownLocale, KnownScope, ListEntry } from '../types/registry.js'
import { CTX_PROP, type CopyContext } from './context.js'
import { injectContext } from './inject.js'
import { markKind } from './kinds.js'
import { editorAttributes, missingFieldValue, reportMisuse, resolveField } from './read.js'

export interface CopyEachProps<
  Field extends KnownField = KnownField,
  Scope extends KnownScope | undefined = KnownScope | undefined,
> {
  field: Field
  /** Always absolute, and always escapes an enclosing collection context. */
  scope?: Scope
  locale?: KnownLocale
  /** Rendered when the list has no entries. */
  empty?: ReactNode
  /**
   * Renders one entry: a plain value, or a record of named ones. The `src` of
   * an image inside an entry is ready to serve; `<Copy.Image node={…} />` puts
   * it through `next/image`.
   */
  children: (entry: ListEntry<Field, Scope>, index: number) => ReactNode
  /** @internal injected by `<Copy.Item>` / `<Copy.List>` */
  [CTX_PROP]?: CopyContext
}

/**
 * What the HTML parser only accepts directly inside a table or a select. It
 * moves a wrapper around these out of the way, taking the page's layout and
 * React's hydration with it.
 */
const UNWRAPPABLE = new Set([
  'tr', 'td', 'th', 'thead', 'tbody', 'tfoot', 'caption', 'colgroup', 'col', 'option', 'optgroup',
])

function isUnwrappable(node: ReactNode): node is ReactElement<Record<string, unknown>> {
  return isValidElement(node) && typeof node.type === 'string' && UNWRAPPABLE.has(node.type)
}

/** Replaces every image node's `src` with the URL it is served from. */
function withImages(value: unknown, srcOf: (node: ImageNode) => string): unknown {
  if (isImageNode(value)) return { ...value, src: srcOf(value) }
  if (Array.isArray(value)) return value.map((entry) => withImages(entry, srcOf))
  if (!isRecord(value)) return value

  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, withImages(entry, srcOf)]))
}

/**
 * Iterates a list held in a field: tags, nav links, a timeline. `<Copy.List>`
 * is its counterpart for a collection, where every entry is a file of its own.
 *
 * A visitor gets what `children` returned and nothing else. In editor mode the
 * entries share one anchor, because the list is edited as a whole. It has no
 * box of its own, so flex, grid and `gap` carry on as if it were not there;
 * selectors that count or name direct children (`ul > li`) do notice it.
 */
async function CopyEach<
  const Field extends KnownField,
  const Scope extends KnownScope | undefined = undefined,
>(props: CopyEachProps<Field, Scope>): Promise<ReactNode> {
  const runtime = getRuntime()
  const { field, scope, locale } = props
  const ctx = props[CTX_PROP]

  const resolved = await resolveField(runtime, {
    field,
    ...(scope === undefined ? {} : { scope }),
    ...(locale === undefined ? {} : { locale }),
    // The context is still handed on to the entries when `scope` escapes it.
    ...(ctx === undefined || scope !== undefined ? {} : { ctx }),
  })

  const session = await runtime.editorSession()

  if (!resolved.missing && !Array.isArray(resolved.value)) {
    return reportMisuse(
      new CopyInkError(
        'INVALID_FIELD_PATH',
        `Field "${field}" does not hold a list, which is what <Copy.Each> iterates.`,
        { field },
      ),
    )
  }

  const inContext = (node: ReactNode): ReactNode => (ctx ? injectContext(node, ctx) : node)

  // `- ` with nothing after it is an unfinished line, not an entry.
  const entries = ((resolved.value ?? []) as unknown[]).filter((entry) => !isMissingValue(entry))
  const attributes = session ? editorAttributes(resolved, field, 'list') : null

  if (entries.length === 0) {
    const fallback = inContext(props.empty)
    const hasFallback = !isMissingValue(fallback) && typeof fallback !== 'boolean'

    if (!attributes) {
      if (hasFallback || !resolved.missing) return fallback ?? null
      return missingFieldValue(runtime.config.missingField, field, resolved.scope)
    }

    // A list of nothing would leave a client nowhere to add the first entry.
    return (
      <span
        {...attributes}
        data-copy-empty="true"
        {...(hasFallback ? { style: { display: 'contents' } } : {})}
      >
        {hasFallback ? fallback : field}
      </span>
    )
  }

  const srcOf = (node: ImageNode): string =>
    resolveImage({
      node,
      mirror: resolved.mirror,
      defaultMirror: resolved.defaultMirror,
      allowedHosts: runtime.config.images.allowedHosts,
      exists: (path) => runtime.store.imageExists(path),
    }).src

  const rendered = entries.map((entry, index) =>
    inContext(props.children(withImages(entry, srcOf) as ListEntry<Field, Scope>, index)),
  )

  const rows = (nodes: readonly ReactNode[]): ReactNode =>
    nodes.map((node, index) => <Fragment key={index}>{node}</Fragment>)

  if (!attributes) return rows(rendered)

  if (rendered.some(isUnwrappable)) {
    return rows(rendered.map((node) => (isUnwrappable(node) ? cloneElement(node, attributes) : node)))
  }

  // A span, because unlike a div it is also legal inside a paragraph.
  return (
    <span {...attributes} style={{ display: 'contents' }}>
      {rows(rendered)}
    </span>
  )
}

export default markKind(CopyEach, 'each')
