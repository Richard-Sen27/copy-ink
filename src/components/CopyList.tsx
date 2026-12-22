import { applyListOptions, type CollectionItem, type SortDirection } from '../content/collections.js'
import { collectionItemScope } from '../core/paths.js'
import type { ItemData, KnownCollection, KnownLocale } from '../types/registry.js'
import { resolveLocale } from '../server/route-context.js'
import { getRuntime } from '../server/runtime.js'
import { toHostItem } from '../server/visibility.js'
import { CTX_PROP, type CopyContext } from './context.js'
import { injectContext } from './inject.js'
import { markKind } from './kinds.js'

export interface CopyListProps<Name extends KnownCollection = KnownCollection> {
  collection: Name
  locale?: KnownLocale
  limit?: number
  orderBy?: string
  direction?: SortDirection
  filter?: (item: CollectionItem<ItemData<Name>>) => boolean
  /** Rendered when the collection has no visible items. */
  empty?: React.ReactNode
  children: (item: CollectionItem<ItemData<Name>>, index: number) => React.ReactNode
  /** @internal */
  [CTX_PROP]?: CopyContext
}

/**
 * Iterates a collection, scoping each rendered row to its own item. Drafts are
 * hidden outside editor mode so a `_draft: true` item never publishes by
 * accident. Items without a translation appear in the default locale.
 */
async function CopyList<Name extends KnownCollection>(
  props: CopyListProps<Name>,
): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const outer = props[CTX_PROP]
  const locale = await resolveLocale(runtime, props.locale, outer?.locale)

  const collection = runtime.store.collection(props.collection)
  const session = await runtime.editorSession()

  const items = applyListOptions(
    runtime.store.listCollectionItemsWithFallback(props.collection, locale),
    collection,
    {
      ...(props.limit === undefined ? {} : { limit: props.limit }),
      ...(props.orderBy === undefined ? {} : { orderBy: props.orderBy }),
      ...(props.direction === undefined ? {} : { direction: props.direction }),
      ...(props.filter === undefined ? {} : { filter: props.filter as (item: CollectionItem) => boolean }),
      includeDrafts: session !== null,
    },
  )

  // There is no item for this to belong to, so it belongs to what is around it.
  if (items.length === 0) return (outer ? injectContext(props.empty, outer) : props.empty) ?? null

  return items.map((item, index) => {
    const ctx: CopyContext = {
      scope: collectionItemScope(collection.path, item.slug),
      locale,
      collection: props.collection,
      slug: item.slug,
      data: item.data,
      own: item.own,
      mirror: runtime.store.collectionMirrorFor(props.collection, item.slug, locale),
    }

    return (
      <CopyListRow key={item.slug}>{injectContext(props.children(toHostItem<Name>(item), index), ctx)}</CopyListRow>
    )
  })
}

/** Keyed wrapper so a row's identity survives reordering without a DOM node. */
function CopyListRow({ children }: { children: React.ReactNode }): React.ReactNode {
  return children
}

export default markKind(CopyList, 'list')
