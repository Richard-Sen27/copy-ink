import type { FieldSchema, OrderBy } from '../config/index.js'
import type { FieldValue, ValueRecord } from '../core/fields.js'
import type { CopyInkUser } from '../server/session.js'

export type { FieldValue } from '../core/fields.js'

/** Collection metadata the editor needs to render create/edit forms. */
export interface EditorCollection {
  readonly name: string
  readonly label: string
  readonly slugFrom: string
  /** Where its items live in the content folder; `_collections/<name>` when absent. */
  readonly path?: string
  /** Route rendering one item, e.g. `/blog/[slug]`; null when it is unknown. */
  readonly route: string | null
  readonly fields: Readonly<Record<string, FieldSchema>>
}

/**
 * Everything the lazily-loaded editor bundle needs to boot. Serialised into
 * the page in editor mode only.
 */
export interface EditorBootConfig {
  readonly apiPath: string
  readonly adminPath: string
  readonly locales: readonly string[]
  readonly defaultLocale: string
  readonly locale: string
  readonly scope: string
  readonly user: CopyInkUser
  readonly collections: readonly EditorCollection[]
  /** Image mirror base per locale, e.g. `{ en: 'content', de: 'content/de' }`. */
  readonly mirrorBases: Readonly<Record<string, string>>
  readonly allowedHosts: readonly string[]
  readonly maxUploadBytes: number
  /**
   * Commit the page was built against, for a backend that can only compare whole
   * branches. Null for the built-in backends, which judge each field by the
   * `before` it was edited from — so nothing on the page waits for GitHub.
   */
  readonly baseSha: string | null
  /**
   * Whether published changes are on the site at once, as when working on the
   * files directly, or only after the host has rebuilt it.
   */
  readonly live?: 'now' | 'after-build'
}

export type ChangeKind =
  | 'field'
  | 'image'
  | 'item-create'
  | 'item-delete'
  | 'item-rename'
  | 'item-draft'
  | 'item-reorder'

export interface FieldChange {
  readonly kind: 'field'
  readonly scope: string
  readonly locale: string
  readonly field: string
  /** What the client was looking at when they edited; decides what is a conflict. */
  readonly before: FieldValue
  /** Null clears the field. */
  readonly after: FieldValue
}

export interface ImageChange {
  readonly kind: 'image'
  readonly scope: string
  readonly locale: string
  readonly field: string
  readonly before: string | null
  /** The whole image from before, for showing what changes. The server reads `before`. */
  readonly original?: FieldValue
  /** Public-relative destination inside the locale's mirror. */
  readonly path: string
  readonly filename: string
  readonly width: number
  readonly height: number
  readonly alt: string
  /** Base64 payload, committed alongside the YAML in a single commit. */
  readonly data: string
  /**
   * Commits the bytes and leaves the YAML alone. For an image whose node already
   * travels inside another change — a list entry — where `field` is only a name.
   */
  readonly uploadOnly?: boolean
}

export interface ItemCreateChange {
  readonly kind: 'item-create'
  readonly collection: string
  readonly locale: string
  readonly slug: string
  readonly values: ValueRecord
}

export interface ItemDeleteChange {
  readonly kind: 'item-delete'
  readonly collection: string
  readonly locale: string
  readonly slug: string
}

/**
 * Gives an item a new address. Its images move with it. Other changes in the
 * same publish may name the item by either address.
 */
export interface ItemRenameChange {
  readonly kind: 'item-rename'
  readonly collection: string
  readonly locale: string
  readonly slug: string
  readonly nextSlug: string
}

export interface ItemDraftChange {
  readonly kind: 'item-draft'
  readonly collection: string
  readonly locale: string
  readonly slug: string
  /** `true` holds the item back from the live site. */
  readonly draft: boolean
}

export interface ItemReorderChange {
  readonly kind: 'item-reorder'
  readonly collection: string
  readonly locale: string
  /** Empty means back to automatic order: every manual position is removed. */
  readonly order: readonly string[]
}

export type Change =
  | FieldChange
  | ImageChange
  | ItemCreateChange
  | ItemDeleteChange
  | ItemRenameChange
  | ItemDraftChange
  | ItemReorderChange

export interface PublishRequest {
  readonly changes: readonly Change[]
  readonly baseSha: string | null
  /** Subject line of the commit. Attribution is always added by the server. */
  readonly message?: string
}

/** Something that changed on the branch after the client started editing it. */
export interface PublishConflict {
  /** A page scope, or an item's scope such as `_collections/posts/hello`. */
  readonly scope: string
  readonly locale: string
  /** Null when the whole item is concerned: it no longer exists. */
  readonly field: string | null
  /** What is there now; null when nothing is. */
  readonly theirs: FieldValue
}

export interface PublishResult {
  readonly ok: boolean
  readonly commitSha?: string
  readonly url?: string
  readonly error?: string
  readonly code?: string
  /** Sent with `STALE_BASE`. */
  readonly conflicts?: readonly PublishConflict[]
}

export interface StudioField {
  /** Dot path within the page. */
  readonly field: string
  readonly label: string
  /** Null when the value is too structured to edit here; `locked` is then true. */
  readonly schema: FieldSchema | null
  /** The value a visitor sees, so an inherited one is filled in. Null when empty. */
  readonly value: FieldValue
  /** True when `value` comes from the default locale because this one has none. */
  readonly inherited: boolean
  readonly locked: boolean
}

export interface StudioPage {
  readonly scope: string
  readonly label: string
  /** Null for site-wide content, which has no page of its own. */
  readonly href: string | null
  readonly fields: readonly StudioField[]
}

export interface StudioItem {
  readonly slug: string
  readonly title: string
  readonly status: 'live' | 'hidden'
  readonly href: string | null
  readonly order: number | null
  /** Field values without the reserved `_` keys, inherited ones filled in. */
  readonly values: ValueRecord
  /** Dot paths whose value comes from the default locale. */
  readonly inherited: readonly string[]
  /** Dot paths the item's own `_locked` list covers. */
  readonly locked: readonly string[]
  /** False when the item exists only in the default locale so far. */
  readonly translated: boolean
}

export interface StudioCollection extends EditorCollection {
  readonly orderBy: OrderBy | null
  /** True once any item has a manual position, which then decides the order. */
  readonly manualOrder: boolean
  /** In the order the site shows them. */
  readonly items: readonly StudioItem[]
}

/** Everything the one-place overview needs, in a single request. */
export interface StudioIndex {
  readonly locale: string
  /** Commit the values were read at; null when the backend has none. */
  readonly sha: string | null
  readonly pages: readonly StudioPage[]
  readonly collections: readonly StudioCollection[]
}
