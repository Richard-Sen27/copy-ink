import type { FieldSchema } from '../config/index.js'
import type { ResolvedCollection } from '../config/resolve.js'
import { applyListOptions } from '../content/collections.js'
import type { ContentStore, LocalisedItem } from '../content/store.js'
import {
  inferSchema,
  isLockedBy,
  isRecord,
  isReservedKey,
  labelFor,
  leafPaths,
  localiseFields,
  readPath,
  type FieldValue,
} from '../core/fields.js'
import { itemHref, scopeHref } from '../core/links.js'
import { isMissingValue, type ContentData } from '../core/path-expr.js'
import { GLOBAL_SCOPE, normaliseScope } from '../core/paths.js'
import type {
  StudioCollection,
  StudioField,
  StudioIndex,
  StudioItem,
  StudioPage,
} from '../editor/types.js'
import type { ManifestEntry } from '../manifest/types.js'
import { readCollectionRoutes, readManifestEntries } from './collection-routes.js'
import type { CurrentContent } from './current-content.js'
import type { CopyInkRuntime } from './runtime.js'

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === ''
}

function isNamespace(value: unknown): boolean {
  return isRecord(value) && !('_type' in value)
}

/** True when a path runs through something that is itself a value, such as an image. */
function insideLeaf(data: unknown, segments: readonly string[]): boolean {
  return segments.some((_, depth) => {
    if (depth === 0) return false
    const parent = readPath(data, segments.slice(0, depth))
    return !isEmpty(parent) && !isNamespace(parent)
  })
}

/** The paths a visitor sees filled in from the default locale. */
function inheritedPaths(data: ContentData, own: ContentData | null): string[] {
  return leafPaths(data).filter((path) => {
    const segments = path.split('.')
    // A line nobody finished is empty everywhere, not borrowed from anywhere.
    return !isMissingValue(readPath(data, segments)) && isMissingValue(readPath(own ?? {}, segments))
  })
}

/** What `GET /content` answers for one scope. */
export function scopeContent(store: ContentStore, scope: string, locale: string) {
  const found = store.readWithFallback(scope, locale)
  const own = found?.own ?? null
  const data = found?.data ?? {}

  return { scope, locale, exists: own !== null, data, inherited: inheritedPaths(data, own) }
}

/** What `GET /collections` and `GET /studio` say about an item's translation. */
export function itemTranslation(item: LocalisedItem) {
  return { translated: item.own !== null, inherited: inheritedPaths(item.data, item.own) }
}

function pageLabel(runtime: CopyInkRuntime, scope: string): string {
  const { pages } = runtime.config
  const declared = Object.hasOwn(pages, scope) ? pages[scope]!.label : null
  if (declared) return declared
  if (scope === '') return 'Home page'
  if (scope === GLOBAL_SCOPE) return 'Site-wide content'
  return labelFor(scope.split('/').at(-1)!)
}

/** What a component in the JSX says about a field no content file mentions yet. */
function schemaFromComponent(component: ManifestEntry['component']): FieldSchema {
  if (component === 'Copy.Image') return { type: 'image' }
  return { type: component === 'Copy.Rich' ? 'richtext' : 'text' }
}

function studioPage(
  runtime: CopyInkRuntime,
  store: ContentStore,
  scope: string,
  locale: string,
  components: ReadonlyMap<string, ManifestEntry['component']>,
): StudioPage {
  const { pages, defaultLocale } = runtime.config
  const declared = Object.hasOwn(pages, scope) ? localiseFields(pages[scope]!.fields, locale) : {}
  const content = store.readWithFallback(scope, locale)
  const data = content?.data ?? {}
  const inherited = new Set(inheritedPaths(data, content?.own ?? null))

  // File order first, since the developer wrote the file in reading order; then
  // what is declared or used in the page but has no value yet.
  const paths = new Set([...leafPaths(data), ...Object.keys(declared), ...components.keys()])

  const fields: StudioField[] = []
  for (const field of paths) {
    const segments = field.split('.')
    if (segments.some((segment) => segment === '' || isReservedKey(segment))) continue

    const value = readPath(data, segments)
    const component = components.get(field)
    let schema = Object.hasOwn(declared, field) ? declared[field]! : null

    // `hero` is only the namespace of `hero.title`, which is listed itself; and
    // a part of an image or a list is edited as part of it.
    if (!schema && (isNamespace(value) || insideLeaf(data, segments))) continue

    if (!schema) {
      schema = isEmpty(value) ? (component ? schemaFromComponent(component) : { type: 'text' }) : inferSchema(value)
      if (schema?.type === 'text' && component === 'Copy.Rich') schema = { type: 'richtext' }
    }

    fields.push({
      field,
      label: labelFor(field, schema),
      schema,
      value: (value ?? null) as FieldValue,
      inherited: inherited.has(field),
      locked:
        schema === null ||
        schema.editable === false ||
        isLockedBy(data._locked, field),
    })
  }

  return {
    scope,
    label: pageLabel(runtime, scope),
    href: scope === GLOBAL_SCOPE ? null : scopeHref(scope, locale, defaultLocale),
    fields,
  }
}

function studioCollection(
  runtime: CopyInkRuntime,
  store: ContentStore,
  collection: ResolvedCollection,
  locale: string,
  route: string | null,
): StudioCollection {
  const { defaultLocale } = runtime.config
  // Items nobody has translated yet are listed too: finding them is half of
  // what a client opens the overview for.
  const all = applyListOptions(
    store.listCollectionItemsWithFallback(collection.name, locale),
    collection,
    { includeDrafts: true },
  )

  const items = all.map((item): StudioItem => {
    const values = Object.fromEntries(
      Object.entries(item.data).filter(([key]) => !isReservedKey(key)),
    ) as Record<string, FieldValue>
    const title = values[collection.slugFrom]

    return {
      slug: item.slug,
      title: typeof title === 'string' && title.trim() !== '' ? title : labelFor(item.slug),
      status: item.draft ? 'hidden' : 'live',
      href: route ? itemHref(route, item.slug, locale, defaultLocale) : null,
      order: item.order,
      values,
      locked: Array.isArray(item.data._locked)
        ? item.data._locked.filter((path): path is string => typeof path === 'string')
        : [],
      ...itemTranslation(item),
    }
  })

  return {
    name: collection.name,
    label: collection.label,
    slugFrom: collection.slugFrom,
    path: collection.path,
    route,
    fields: localiseFields(collection.fields, locale),
    orderBy: collection.orderBy,
    manualOrder: items.some((item) => item.order !== null),
    items,
  }
}

/**
 * All content in one answer, for the overview. Content is text and already in
 * memory by the time this runs, so sending it once is cheaper than a request
 * per page — and it is what makes searching everything instant.
 */
export function studioIndex(
  runtime: CopyInkRuntime,
  { store, sha }: CurrentContent,
  locale: string,
): StudioIndex {
  const { config, fs } = runtime

  // From the deployed build: it describes the code that is running, and is
  // often not committed at all.
  const routes = readCollectionRoutes(runtime.store.root, fs, config)
  const components = new Map<string, Map<string, ManifestEntry['component']>>()

  for (const entry of readManifestEntries(runtime.store.root, fs)) {
    if (entry.scope === null || entry.field === null || entry.collection !== null) continue
    const scope = normaliseScope(entry.scope)
    const page = components.get(scope) ?? new Map<string, ManifestEntry['component']>()
    page.set(entry.field, entry.component)
    components.set(scope, page)
  }

  const scopes = new Set([
    ...store.listScopes(locale).map((entry) => entry.scope),
    ...store.listScopes(config.defaultLocale).map((entry) => entry.scope),
    ...Object.keys(config.pages),
    ...[...components.keys()].filter((scope) => !store.itemForScope(scope)),
  ])

  return {
    locale,
    sha,
    pages: [...scopes]
      .sort((a, b) => a.localeCompare(b))
      .map((scope) => studioPage(runtime, store, scope, locale, components.get(scope) ?? new Map())),
    collections: Object.values(config.collections).map((collection) =>
      studioCollection(runtime, store, collection, locale, routes[collection.name] ?? null),
    ),
  }
}
