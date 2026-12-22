import type { CollectionItem } from '../content/collections.js'
import type { LocalisedItem } from '../content/store.js'
import type { ItemData } from '../types/registry.js'
import type { CopyInkRuntime } from './runtime.js'

/**
 * Withholds a draft from anyone who is not editing.
 *
 * The session is only looked up once there is a draft to decide about, and that
 * lookup answers "no" outside a request — so a published item costs nothing,
 * and a build that prerenders every slug simply leaves its drafts out.
 */
export async function visibleItem<Item extends CollectionItem>(
  runtime: CopyInkRuntime,
  item: Item | null,
  includeDrafts = false,
): Promise<Item | null> {
  if (!item?.draft || includeDrafts) return item
  return (await runtime.editorSession()) ? item : null
}

/**
 * An item as a host sees it: `data` typed from the generated registry, and
 * without the untranslated layer, which would otherwise double the payload of
 * any client component the item is handed to.
 */
export function toHostItem<Name extends string>(item: LocalisedItem): CollectionItem<ItemData<Name>> {
  const { own: _own, ...rest } = item
  return rest as unknown as CollectionItem<ItemData<Name>>
}
