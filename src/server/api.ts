import { applyListOptions, type CollectionItem, type ListOptions } from '../content/collections.js'
import { getAtPath, isMissingValue, parseFieldPath, type ContentData } from '../core/path-expr.js'
import type {
  ItemData,
  KnownCollection,
  KnownField,
  KnownLocale,
  KnownScope,
} from '../types/registry.js'
import { resolveLocale, resolveRouteContext } from './route-context.js'
import { getRuntime } from './runtime.js'
import { toHostItem, visibleItem } from './visibility.js'

export interface CopyReader {
  readonly scope: string
  readonly locale: string
  /** Coerced to a string; a missing field reads as `''`. */
  get(field: KnownField): string
  /** The raw parsed value, including typed nodes. */
  raw<Value = unknown>(field: KnownField): Value
  has(field: KnownField): boolean
  /** The whole parsed document. */
  all(): ContentData
}

export interface GetCopyOptions {
  /** Always absolute. Defaults to the current route. */
  readonly scope?: KnownScope
  readonly locale?: KnownLocale
}

function toReader(scope: string, locale: string, data: ContentData): CopyReader {
  const read = (field: string): unknown => getAtPath(data, parseFieldPath(field))

  return {
    scope,
    locale,
    raw: <Value,>(field: string) => read(field) as Value,
    has: (field) => !isMissingValue(read(field)),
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
  readonly locale?: KnownLocale
  /** Returns a `_draft: true` item to visitors too. Off, only an editor gets one. */
  readonly includeDrafts?: boolean
}

/**
 * One collection item, with the same default-locale fallback as `<Copy.Item>`.
 * A draft reads as null outside editor mode, so a page that answers null with
 * `notFound()` keeps it off the site.
 */
export async function getItem<Name extends KnownCollection>(
  collection: Name,
  slug: string,
  options: GetItemOptions = {},
): Promise<CollectionItem<ItemData<Name>> | null> {
  const runtime = getRuntime()
  const locale = await resolveLocale(runtime, options.locale)
  const item = runtime.store.readCollectionItemWithFallback(collection, slug, locale)

  const visible = await visibleItem(runtime, item, options.includeDrafts)
  return visible && toHostItem<Name>(visible)
}

export interface GetListOptions<Data = ContentData> extends ListOptions<Data> {
  readonly locale?: KnownLocale
}

/** Every visible item in a collection, ordered the same way `<Copy.List>` orders. */
export async function getList<Name extends KnownCollection>(
  collection: Name,
  options: GetListOptions<ItemData<Name>> = {},
): Promise<CollectionItem<ItemData<Name>>[]> {
  const runtime = getRuntime()
  const locale = await resolveLocale(runtime, options.locale)

  return applyListOptions(
    runtime.store.listCollectionItemsWithFallback(collection, locale),
    runtime.store.collection(collection),
    options as ListOptions,
  ).map((item) => toHostItem<Name>(item))
}

/** Slugs for `generateStaticParams`. */
export async function getSlugs(
  collection: KnownCollection,
  options: GetItemOptions = {},
): Promise<string[]> {
  return (await getList(collection, options)).map((item) => item.slug)
}
