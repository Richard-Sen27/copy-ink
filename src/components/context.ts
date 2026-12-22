import type { ContentData } from '../core/path-expr.js'
import type { KnownField, KnownLocale, KnownScope } from '../types/registry.js'

/**
 * Prop name used to carry resolved context down a statically-known element
 * tree. Server Components have no React context, so `<Copy.Item>` injects this
 * into its descendants at render time instead.
 */
export const CTX_PROP = '__copyInkCtx'

export interface CopyContext {
  readonly scope: string
  /** Locale that was asked for, which is where an edit goes — never the fallback. */
  readonly locale: string
  /** Set when the context came from a collection rather than a route. */
  readonly collection?: string
  readonly slug?: string
  /** Item data, already read — saves every child re-reading the file. */
  readonly data?: ContentData
  /** The part of `data` that `locale` itself provides; null when none of it is. */
  readonly own?: ContentData | null
  /** Public-relative image mirror directory for this context. */
  readonly mirror?: string
}

/** Props every field-reading component shares. */
export interface FieldComponentProps {
  field: KnownField
  /**
   * Always absolute, and always escapes an enclosing collection context.
   * One rule, no exceptions.
   */
  scope?: KnownScope
  locale?: KnownLocale
  /** @internal injected by `<Copy.Item>` / `<Copy.List>` */
  [CTX_PROP]?: CopyContext
}
