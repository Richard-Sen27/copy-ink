import type { FieldSchema } from '../config/index.js'
import type { CopyInkUser } from '../server/session.js'

/** Collection metadata the editor needs to render create/edit forms. */
export interface EditorCollection {
  readonly name: string
  readonly label: string
  readonly slugFrom: string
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
  /** Base commit the session started from; publishes are rejected if it moved. */
  readonly baseSha: string | null
}

export type ChangeKind =
  | 'field'
  | 'image'
  | 'item-create'
  | 'item-delete'
  | 'item-draft'
  | 'item-reorder'

export interface FieldChange {
  readonly kind: 'field'
  readonly scope: string
  readonly locale: string
  readonly field: string
  readonly before: string | null
  readonly after: string
}

export interface ImageChange {
  readonly kind: 'image'
  readonly scope: string
  readonly locale: string
  readonly field: string
  readonly before: string | null
  /** Public-relative destination inside the locale's mirror. */
  readonly path: string
  readonly filename: string
  readonly width: number
  readonly height: number
  readonly alt: string
  /** Base64 payload, committed alongside the YAML in a single commit. */
  readonly data: string
}

export interface ItemCreateChange {
  readonly kind: 'item-create'
  readonly collection: string
  readonly locale: string
  readonly slug: string
  readonly values: Readonly<Record<string, unknown>>
}

export interface ItemDeleteChange {
  readonly kind: 'item-delete'
  readonly collection: string
  readonly locale: string
  readonly slug: string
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
  readonly order: readonly string[]
}

export type Change =
  | FieldChange
  | ImageChange
  | ItemCreateChange
  | ItemDeleteChange
  | ItemDraftChange
  | ItemReorderChange

export interface PublishRequest {
  readonly changes: readonly Change[]
  readonly baseSha: string | null
  readonly message?: string
}

export interface PublishResult {
  readonly ok: boolean
  readonly commitSha?: string
  readonly url?: string
  readonly error?: string
  readonly code?: string
}
