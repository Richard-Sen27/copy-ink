import { CopyInkError } from '../core/errors.js'
import type { KnownCollection, KnownLocale } from '../types/registry.js'
import { collectionItemScope } from '../core/paths.js'
import { resolveRouteContext } from '../server/route-context.js'
import { getRuntime } from '../server/runtime.js'
import type { CopyContext } from './context.js'
import { injectContext } from './inject.js'
import { markKind } from './kinds.js'

export interface CopyItemProps {
  collection: KnownCollection
  /** Item slug, typically `params.slug`. */
  item: string
  locale?: KnownLocale
  children: React.ReactNode
}

/**
 * Reads one collection item and scopes its subtree to that item. Split from
 * `<Copy.List>` deliberately — reading one item and iterating are different
 * enough that a single component with a mode flag gets awkward.
 */
async function CopyItem(props: CopyItemProps): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const { locale } = await resolveRouteContext(runtime, props.locale)

  const collection = runtime.store.collection(props.collection)
  const item = runtime.store.readCollectionItemWithFallback(props.collection, props.item, locale)

  if (!item) {
    if (runtime.config.missingField === 'error') {
      throw new CopyInkError(
        'UNKNOWN_ITEM',
        `No item "${props.item}" in collection "${props.collection}".`,
        { collection: props.collection, item: props.item, locale },
      )
    }
    return null
  }

  const ctx: CopyContext = {
    scope: collectionItemScope(collection.path, item.slug),
    locale: item.locale,
    collection: props.collection,
    slug: item.slug,
    data: item.data,
    mirror: runtime.store.collectionMirrorFor(props.collection, item.slug, item.locale),
  }

  return injectContext(props.children, ctx)
}

export default markKind(CopyItem, 'item')
