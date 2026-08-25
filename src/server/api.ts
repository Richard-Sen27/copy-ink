import { applyListOptions, type CollectionItem, type ListOptions } from '../content/collections.js'
import { getAtPath, parseFieldPath, type ContentData } from '../core/path-expr.js'
import { resolveLocale, resolveRouteContext } from './route-context.js'
import { getRuntime } from './runtime.js'

export interface CopyReader {
  readonly scope: string
  readonly locale: string
  /** Coerced to a string; a missing field reads as `''`. */
  get(field: string): string
  /** The raw parsed value, including typed nodes. */
  raw(field: string): unknown
  has(field: string): boolean
  /** The whole parsed document. */
  all(): ContentData
}

export interface GetCopyOptions {
  /** Always absolute. Defaults to the current route. */
  readonly scope?: string
  readonly locale?: string
}

function toReader(scope: string, locale: string, data: ContentData): CopyReader {
  const read = (field: string): unknown => getAtPath(data, parseFieldPath(field))

  return {
    scope,
    locale,
    raw: read,
    has: (field) => read(field) !== undefined,
    all: () => data,
    get: (field) => {
      const value = read(field)
      if (typeof value === 'string') return value
      if (typeof value === 'number' || typeof value === 'boolean') return String(value)
      return ''
    },
  }
}

/**
 * Reads copy outside JSX — `generateMetadata`, route handlers, `alt` strings,
 * anywhere a component cannot go. Everything is on the filesystem, so this
 * never makes a network call.
 */
export async function getCopy(options: GetCopyOptions = {}): Promise<CopyReader> {
  const runtime = getRuntime()

  // An explicit scope needs no request context, so a page that supplies one
  // stays statically prerenderable.
  const scope =
    options.scope ?? (await resolveRouteContext(runtime, options.locale)).scope
  const locale = await resolveLocale(runtime, options.locale)

  const content = runtime.store.readWithFallback(scope, locale)
  return toReader(scope, locale, content?.data ?? {})
}

export interface GetItemOptions {
  readonly locale?: string
}

/** One collection item, with the same default-locale fallback as `<Copy.Item>`. */
export async function getItem(
  collection: string,
  slug: string,
  options: GetItemOptions = {},
): Promise<CollectionItem | null> {
  const runtime = getRuntime()
  const locale = await resolveLocale(runtime, options.locale)
  return runtime.store.readCollectionItemWithFallback(collection, slug, locale)
}

export interface GetListOptions extends ListOptions {
  readonly locale?: string
}

/** Every visible item in a collection, ordered the same way `<Copy.List>` orders. */
export async function getList(
  collection: string,
  options: GetListOptions = {},
): Promise<CollectionItem[]> {
  const runtime = getRuntime()
  const locale = await resolveLocale(runtime, options.locale)

  return applyListOptions(
    runtime.store.listCollectionItems(collection, locale),
    runtime.store.collection(collection),
    options,
  )
}

/** Slugs for `generateStaticParams`. */
export async function getSlugs(collection: string, options: GetItemOptions = {}): Promise<string[]> {
  return (await getList(collection, options)).map((item) => item.slug)
}
