import { applyListOptions, type CollectionItem, type SortDirection } from '../content/collections.js'
import { collectionItemScope } from '../core/paths.js'
import type { KnownCollection, KnownLocale } from '../types/registry.js'
import { resolveRouteContext } from '../server/route-context.js'
import { getRuntime } from '../server/runtime.js'
import type { CopyContext } from './context.js'
import { injectContext } from './inject.js'
import { markKind } from './kinds.js'

export interface CopyListProps {
  collection: KnownCollection
  locale?: KnownLocale
  limit?: number
  orderBy?: string
  direction?: SortDirection
  filter?: (item: CollectionItem) => boolean
  /** Rendered when the collection has no visible items. */
  empty?: React.ReactNode
  children: (item: CollectionItem, index: number) => React.ReactNode
}

/**
 * Iterates a collection, scoping each rendered row to its own item. Drafts are
 * hidden outside editor mode so a `_draft: true` item never publishes by
 * accident.
 */
async function CopyList(props: CopyListProps): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const { locale } = await resolveRouteContext(runtime, props.locale)

  const collection = runtime.store.collection(props.collection)
  const session = await runtime.editorSession()

  const items = applyListOptions(
    runtime.store.listCollectionItems(props.collection, locale),
    collection,
    {
      ...(props.limit === undefined ? {} : { limit: props.limit }),
      ...(props.orderBy === undefined ? {} : { orderBy: props.orderBy }),
      ...(props.direction === undefined ? {} : { direction: props.direction }),
      ...(props.filter === undefined ? {} : { filter: props.filter }),
      includeDrafts: session !== null,
    },
  )

  if (items.length === 0) return props.empty ?? null

  return items.map((item, index) => {
    const ctx: CopyContext = {
      scope: collectionItemScope(collection.path, item.slug),
      locale: item.locale,
      collection: props.collection,
      slug: item.slug,
      data: item.data,
      mirror: runtime.store.collectionMirrorFor(props.collection, item.slug, item.locale),
    }

    return (
      <CopyListRow key={item.slug}>{injectContext(props.children(item, index), ctx)}</CopyListRow>
    )
  })
}

/** Keyed wrapper so a row's identity survives reordering without a DOM node. */
function CopyListRow({ children }: { children: React.ReactNode }): React.ReactNode {
  return children
}

export default markKind(CopyList, 'list')
