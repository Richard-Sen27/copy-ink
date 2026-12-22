import type { FieldSchema } from '../config/index.js'
import { CopyInkError } from '../core/errors.js'
import { isLockedBy } from '../core/fields.js'
import { getAtPath, isMissingValue, parseFieldPath, type ContentData } from '../core/path-expr.js'
import { normaliseScope } from '../core/paths.js'
import { noteRouteField } from '../server/request-defaults.js'
import { resolveLocale, resolveRouteContext } from '../server/route-context.js'
import type { CopyInkRuntime } from '../server/runtime.js'
import type { CopyContext } from './context.js'

export interface FieldRequest {
  readonly field: string
  readonly scope?: string
  readonly locale?: string
  readonly ctx?: CopyContext
}

export interface ResolvedField {
  readonly value: unknown
  readonly missing: boolean
  readonly scope: string
  /** Locale the value was actually read from, after any fallback. */
  readonly locale: string
  /** That locale again when it is not the requested one, else null. */
  readonly fallback: string | null
  /** Locale that was asked for, which is what an edit would write to. */
  readonly requestedLocale: string
  readonly mirror: string
  readonly defaultMirror: string
  readonly collection: string | null
  readonly slug: string | null
  readonly locked: boolean
  readonly schema: FieldSchema | null
}

function schemaFor(
  runtime: CopyInkRuntime,
  collection: string | null,
  scope: string,
  field: string,
): FieldSchema | null {
  const { collections, pages } = runtime.config

  if (!collection) {
    const page = Object.hasOwn(pages, scope) ? pages[scope] : undefined
    return page && Object.hasOwn(page.fields, field) ? page.fields[field]! : null
  }

  const root = parseFieldPath(field)[0]!
  return collections[collection]?.fields[root] ?? null
}

/**
 * Resolves a field to its value and the metadata the editor needs.
 *
 * The chain is fixed: an explicit `scope` wins and is always absolute, then an
 * enclosing `<Copy.Item>`, `<Copy.List>` or `<Copy.Page>`, then the current route.
 */
export async function resolveField(
  runtime: CopyInkRuntime,
  request: FieldRequest,
): Promise<ResolvedField> {
  const segments = parseFieldPath(request.field)
  const { store, config } = runtime

  const finish = (input: {
    scope: string
    requestedLocale: string
    data: ContentData | undefined
    /** What the requested locale's own file says, before any fallback. */
    own: ContentData | null | undefined
    collection: string | null
    slug: string | null
    mirror: string
    defaultMirror: string
  }): ResolvedField => {
    const value = input.data === undefined ? undefined : getAtPath(input.data, segments)
    const schema = schemaFor(runtime, input.collection, input.scope, request.field)
    const missing = isMissingValue(value)

    // Fallback is decided per field: a page can be translated apart from one
    // line, and that line is what the editor has to point out.
    const translated = input.own ? !isMissingValue(getAtPath(input.own, segments)) : false
    const fallback = !missing && !translated ? config.defaultLocale : null

    return {
      value,
      missing,
      scope: input.scope,
      locale: fallback ?? input.requestedLocale,
      fallback,
      requestedLocale: input.requestedLocale,
      mirror: input.mirror,
      defaultMirror: input.defaultMirror,
      collection: input.collection,
      slug: input.slug,
      locked: schema?.editable === false || isLockedBy(input.data?._locked, request.field),
      schema,
    }
  }

  // 1. An explicit scope is absolute and escapes any collection context.
  if (request.scope !== undefined) {
    const scope = normaliseScope(request.scope)
    const locale = await resolveLocale(runtime, request.locale, request.ctx?.locale)
    const content = store.readWithFallback(scope, locale)

    return finish({
      scope,
      requestedLocale: locale,
      data: content?.data,
      own: content?.own,
      collection: null,
      slug: null,
      mirror: store.mirrorFor(scope, locale),
      defaultMirror: store.mirrorFor(scope, config.defaultLocale),
    })
  }

  // 2. An enclosing <Copy.Item>, <Copy.List> or <Copy.Page>.
  const ctx = request.ctx
  if (ctx) {
    const locale = request.locale ?? ctx.locale

    if (ctx.collection && ctx.slug) {
      const item =
        locale === ctx.locale && ctx.data
          ? { data: ctx.data, own: ctx.own === undefined ? ctx.data : ctx.own }
          : store.readCollectionItemWithFallback(ctx.collection, ctx.slug, locale)

      return finish({
        scope: ctx.scope,
        requestedLocale: locale,
        data: item?.data,
        own: item?.own,
        collection: ctx.collection,
        slug: ctx.slug,
        mirror: store.collectionMirrorFor(ctx.collection, ctx.slug, locale),
        defaultMirror: store.collectionMirrorFor(ctx.collection, ctx.slug, config.defaultLocale),
      })
    }

    const content =
      locale === ctx.locale && ctx.data
        ? { data: ctx.data, own: ctx.own === undefined ? ctx.data : ctx.own }
        : store.readWithFallback(ctx.scope, locale)

    return finish({
      scope: ctx.scope,
      requestedLocale: locale,
      data: content?.data,
      own: content?.own,
      collection: null,
      slug: null,
      mirror: ctx.mirror ?? store.mirrorFor(ctx.scope, locale),
      defaultMirror: store.mirrorFor(ctx.scope, config.defaultLocale),
    })
  }

  // 3. The current route, resolved server-side from the middleware header.
  noteRouteField(request.field)
  const route = await resolveRouteContext(runtime, request.locale)
  const content = store.readWithFallback(route.scope, route.locale)

  return finish({
    scope: route.scope,
    requestedLocale: route.locale,
    data: content?.data,
    own: content?.own,
    collection: null,
    slug: null,
    mirror: store.mirrorFor(route.scope, route.locale),
    defaultMirror: store.mirrorFor(route.scope, config.defaultLocale),
  })
}

/** Data attributes the editor bundle scans for. Present in editor mode only. */
export function editorAttributes(
  resolved: ResolvedField,
  field: string,
  kind: 'text' | 'rich' | 'image' | 'list',
  /** The text on the page came out of a `format`, and is not the value itself. */
  formatted = false,
): Record<string, string> {
  return {
    'data-copy-field': field,
    'data-copy-scope': resolved.scope,
    'data-copy-locale': resolved.requestedLocale,
    'data-copy-kind': kind,
    'data-copy-mirror': resolved.mirror,
    ...(resolved.collection ? { 'data-copy-collection': resolved.collection } : {}),
    ...(resolved.slug ? { 'data-copy-slug': resolved.slug } : {}),
    ...(resolved.missing ? { 'data-copy-empty': 'true' } : {}),
    ...(resolved.fallback ? { 'data-copy-fallback': resolved.fallback } : {}),
    ...(formatted ? { 'data-copy-formatted': 'true' } : {}),
    ...(resolved.locked ? { 'data-copy-locked': 'true' } : {}),
  }
}

/**
 * A component pointed at the wrong kind of field is the developer's mistake, so
 * the developer gets the error. By the time a client's page is live it costs
 * them that one spot, never the page.
 */
export function reportMisuse(error: CopyInkError): null {
  if (process.env.NODE_ENV !== 'production') throw error

  console.error('[copy-ink]', error.message)
  return null
}

/** Production behaviour for a field that exists in JSX but not in YAML. */
export function missingFieldValue(
  behaviour: 'empty' | 'key' | 'error',
  field: string,
  scope: string,
): string | null {
  switch (behaviour) {
    case 'key':
      return field
    case 'error':
      throw new CopyInkError(
        'MISSING_FIELD',
        `Field "${field}" is missing from scope "${scope || '/'}".`,
        { field, scope },
      )
    case 'empty':
    default:
      return null
  }
}
