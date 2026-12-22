import { CopyInkError } from '../core/errors.js'
import type { KnownCollection, KnownLocale } from '../types/registry.js'
import { collectionItemScope } from '../core/paths.js'
import { resolveLocale } from '../server/route-context.js'
import { getRuntime } from '../server/runtime.js'
import { visibleItem } from '../server/visibility.js'
import { CTX_PROP, type CopyContext } from './context.js'
import { injectContext } from './inject.js'
import { markKind } from './kinds.js'

export interface CopyItemProps {
  collection: KnownCollection
  /** Item slug, typically `params.slug`. */
  item: string
  locale?: KnownLocale
  /** Renders a `_draft: true` item to visitors too. Off, only an editor sees one. */
  includeDrafts?: boolean
  children: React.ReactNode
  /** @internal */
  [CTX_PROP]?: CopyContext
}

/**
 * Reads one collection item and scopes its subtree to that item. Split from
 * `<Copy.List>` deliberately — reading one item and iterating are different
 * enough that a single component with a mode flag gets awkward.
 *
 * A draft is an unknown item to a visitor: hiding it from lists alone would
 * leave it one guessed URL away.
 */
async function CopyItem(props: CopyItemProps): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const locale = await resolveLocale(runtime, props.locale, props[CTX_PROP]?.locale)

  const collection = runtime.store.collection(props.collection)
  const found = runtime.store.readCollectionItemWithFallback(props.collection, props.item, locale)
  const item = await visibleItem(runtime, found, props.includeDrafts)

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
    locale,
    collection: props.collection,
    slug: item.slug,
    data: item.data,
    own: item.own,
    mirror: runtime.store.collectionMirrorFor(props.collection, item.slug, locale),
  }

  return injectContext(props.children, ctx)
}

export default markKind(CopyItem, 'item')
