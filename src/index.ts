import CopyField from './components/Copy.js'
import CopyEach from './components/CopyEach.js'
import CopyImage from './components/CopyImage.js'
import CopyItem from './components/CopyItem.js'
import CopyList from './components/CopyList.js'
import CopyPage from './components/CopyPage.js'
import CopyRich from './components/CopyRich.js'

/**
 * `Copy` is both the single-field component and the namespace. Alias the import
 * if the name collides with something in your codebase.
 */
export const Copy = Object.assign(CopyField, {
  Page: CopyPage,
  Item: CopyItem,
  List: CopyList,
  Each: CopyEach,
  Image: CopyImage,
  Rich: CopyRich,
})

export { CopyInkProvider, useCopy } from './components/provider.js'
export type { CopyAccessor, CopySnapshot } from './components/provider.js'

export type { CopyPageProps } from './components/CopyPage.js'
export type { CopyFormat, CopyProps } from './components/Copy.js'
export type { CopyRichProps } from './components/CopyRich.js'
export type { CopyEachProps } from './components/CopyEach.js'
export type { CopyImageNodeProps, CopyImageProps } from './components/CopyImage.js'
export type { CopyItemProps } from './components/CopyItem.js'
export type { CopyListProps } from './components/CopyList.js'

export type { CollectionItem, ListOptions, SortDirection } from './content/collections.js'
export type { ContentData, TypedNode } from './core/path-expr.js'
export { isAllowedHost, isImageNode, isRemoteSrc } from './core/images.js'
export type { ImageNode } from './core/images.js'

export type {
  CollectionDataFor,
  CopyInkCollectionData,
  CopyInkPageData,
  CopyInkRegistry,
  ItemData,
  KnownCollection,
  KnownField,
  KnownLocale,
  KnownScope,
  ListEntry,
  ValueOf,
} from './types/registry.js'

export { CopyInkError, isCopyInkError } from './core/errors.js'
export type { CopyInkErrorCode, Issue, IssueSeverity } from './core/errors.js'
