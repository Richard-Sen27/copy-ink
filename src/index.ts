import CopyField from './components/Copy.js'
import CopyImage from './components/CopyImage.js'
import CopyItem from './components/CopyItem.js'
import CopyList from './components/CopyList.js'
import CopyRich from './components/CopyRich.js'

/**
 * `Copy` is both the single-field component and the namespace. Alias the import
 * if the name collides with something in your codebase.
 */
export const Copy = Object.assign(CopyField, {
  Item: CopyItem,
  List: CopyList,
  Image: CopyImage,
  Rich: CopyRich,
})

export { CopyInkProvider, useCopy } from './components/provider.js'
export type { CopyAccessor, CopySnapshot } from './components/provider.js'

export type { CopyProps } from './components/Copy.js'
export type { CopyRichProps } from './components/CopyRich.js'
export type { CopyImageProps } from './components/CopyImage.js'
export type { CopyItemProps } from './components/CopyItem.js'
export type { CopyListProps } from './components/CopyList.js'

export type { CollectionItem, ListOptions, SortDirection } from './content/collections.js'
export type { ContentData, TypedNode } from './core/path-expr.js'
export { isAllowedHost, isImageNode, isRemoteSrc } from './core/images.js'
export type { ImageNode } from './core/images.js'

export type {
  CollectionDataFor,
  CopyInkCollectionData,
  CopyInkRegistry,
  ItemData,
  KnownCollection,
  KnownField,
  KnownLocale,
  KnownScope,
} from './types/registry.js'

export { CopyInkError, isCopyInkError } from './core/errors.js'
export type { CopyInkErrorCode, Issue, IssueSeverity } from './core/errors.js'
