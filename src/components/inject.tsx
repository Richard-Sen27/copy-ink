import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { CTX_PROP, type CopyContext } from './context.js'
import { isFieldKind, kindOf } from './kinds.js'

/**
 * An element handed over in a prop — `title={<Copy field="title" />}` — is as
 * much part of the tree as a child, and nothing on screen says which it was.
 */
function injectProps(props: Record<string, unknown>, ctx: CopyContext): Record<string, unknown> | null {
  let changed: Record<string, unknown> | null = null

  for (const [name, value] of Object.entries(props)) {
    if (name === 'children') continue

    // Mapped by hand rather than through `Children.map`, which would rewrite
    // the keys of an array the receiving component may want to read.
    const next = Array.isArray(value)
      ? value.map((entry: unknown) => (isValidElement(entry) ? injectContext(entry, ctx) : entry))
      : isValidElement(value)
        ? injectContext(value, ctx)
        : value

    const same = Array.isArray(value)
      ? (next as unknown[]).every((entry, index) => entry === value[index])
      : next === value

    if (!same) changed = { ...(changed ?? {}), [name]: next }
  }

  return changed
}

/**
 * Walks a statically-known element tree and hands `CopyContext` to every
 * copy-ink field component inside it.
 *
 * Server Components cannot use React context, and `AsyncLocalStorage` does not
 * survive the gap between a parent returning and React rendering its children.
 * Children are, however, plain element objects at this point, so the context
 * can be attached directly.
 *
 * A field component with an explicit `scope` is skipped — `scope` is absolute
 * and always escapes collection context. `<Copy.Item>` and `<Copy.List>`
 * establish their own context, so their subtrees are left untouched.
 *
 * The tree must be statically present: a `<Copy>` rendered from inside another
 * component's body is invisible here and needs an explicit `scope`.
 */
export function injectContext(node: ReactNode, ctx: CopyContext): ReactNode {
  if (node === null || node === undefined || typeof node === 'boolean') return node
  if (typeof node === 'string' || typeof node === 'number') return node

  if (Array.isArray(node)) {
    let changed = false
    const mapped = Children.map(node, (child) => {
      const next = injectContext(child, ctx)
      if (next !== child) changed = true
      return next
    })
    return changed ? mapped : node
  }

  if (!isValidElement(node)) return node

  const element = node as ReactElement<Record<string, unknown>>
  const kind = kindOf(element.type)

  // Nested collection scopes bring their own context.
  if (kind === 'item' || kind === 'list') return node

  // Takes the context whatever its own `scope`: the entries it has yet to render
  // are part of this tree, and only it can pass the context on to them.
  if (kind === 'each') {
    return element.props[CTX_PROP] === undefined ? cloneElement(element, { [CTX_PROP]: ctx }) : node
  }

  if (isFieldKind(kind)) {
    if (element.props.scope !== undefined) return node
    if (element.props[CTX_PROP] !== undefined) return node
    return cloneElement(element, { [CTX_PROP]: ctx })
  }

  const props = injectProps(element.props, ctx)
  const children = element.props.children as ReactNode
  const mapped = injectContext(children, ctx)

  if (mapped === children) return props ? cloneElement(element, props) : node

  return cloneElement(element, props ?? undefined, mapped)
}
