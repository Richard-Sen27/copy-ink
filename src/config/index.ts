/**
 * Public configuration surface. Imported by the host project's
 * `copy-ink.config.ts` via `defineConfig`.
 */

export type FieldType = 'text' | 'richtext' | 'image' | 'date' | 'number' | 'boolean' | 'select' | 'list'

interface FieldCommon {
  /** Human label shown in the editor. Defaults to a prettified key name. */
  label?: string
  required?: boolean
  /**
   * `false` locks the field in the editor (legal copy, pricing) while leaving
   * it fully readable by code. Defaults to `true`.
   */
  editable?: boolean
  /** Helper text shown under the input in the editor. */
  description?: string
}

export interface TextField extends FieldCommon {
  type: 'text'
  multiline?: boolean
  maxLength?: number
}

export interface RichTextField extends FieldCommon {
  type: 'richtext'
}

export interface ImageField extends FieldCommon {
  type: 'image'
}

export interface DateField extends FieldCommon {
  type: 'date'
}

export interface NumberField extends FieldCommon {
  type: 'number'
  min?: number
  max?: number
  step?: number
}

export interface BooleanField extends FieldCommon {
  type: 'boolean'
}

export interface SelectOption {
  label: string
  /** The label in other languages, by locale: `{ de: 'Brennen' }`. */
  labels?: Readonly<Record<string, string>>
  value: string
}

export interface SelectField extends FieldCommon {
  type: 'select'
  options: ReadonlyArray<string | SelectOption>
  /** Stores a list of the chosen values instead of one. */
  multiple?: boolean
}

/** A repeating field: nav links, tags, a timeline. */
export interface ListField extends FieldCommon {
  type: 'list'
  /** One value per entry, or a group of named fields per entry. */
  of: Exclude<FieldSchema, ListField> | { fields: Record<string, FieldSchema> }
  /** What one entry is called, e.g. "Link", so the editor can say "Add link". */
  itemLabel?: string
  min?: number
  max?: number
}

export type FieldSchema =
  | TextField
  | RichTextField
  | ImageField
  | DateField
  | NumberField
  | BooleanField
  | SelectField
  | ListField

export interface OrderBy {
  field: string
  direction: 'asc' | 'desc'
}

export interface CollectionSchema {
  /** Human label for the editor's collection list. */
  label?: string
  /**
   * Directory holding the collection's items, relative to the locale's content
   * root. Conventionally `_collections/<name>`.
   */
  path: string
  /** Field whose value seeds a new item's slug. */
  slugFrom: string
  /**
   * Route rendering one item, e.g. `/blog/[slug]`, so the editor can offer to
   * open one. Normally derived from your JSX by `copy-ink types`; set it when
   * the scan cannot tell, or to override what it found.
   */
  route?: string
  orderBy?: OrderBy
  fields: Record<string, FieldSchema>
}

/**
 * Names and types a page's fields. Optional throughout: a field left out is
 * inferred from the value it already holds.
 */
export interface PageSchema {
  /** What the editor calls the page. Defaults to a prettified path. */
  label?: string
  /** Keyed by dot path, e.g. `hero.title`. */
  fields?: Record<string, FieldSchema>
}

export type MissingFieldBehaviour = 'empty' | 'key' | 'error'
export type LocaleFallback = 'default' | 'empty'
export type PublishStrategy = 'direct'

export interface ImagesConfig {
  /**
   * Hosts a client is allowed to paste a remote image URL from. Written to
   * `.copy-ink/image-hosts.json` for `next.config` to consume. A leading
   * `*.` matches one level of subdomain.
   */
  allowedHosts?: string[]
  /** Rejected above this size at upload time. Defaults to 8 MB. */
  maxUploadBytes?: number
}

export interface AuthConfig {
  provider: 'github'
  /** GitHub logins or email addresses permitted to edit. */
  allowlist: string[]
}

export interface BackendConfig {
  type: 'github' | 'local'
  /** `owner/repo`. Required when `type` is `github`. */
  repo?: string
  branch?: string
  /** v1 supports `direct` only; `branch` lands in v2. */
  strategy?: PublishStrategy
}

export interface CopyInkConfig {
  /** Content root, relative to the project root. Defaults to `content`. */
  contentDir?: string
  /** Next's static directory. Defaults to `public`. */
  publicDir?: string
  defaultLocale?: string
  locales?: string[]
  /** Inject `meta:` from the route's content file into `generateMetadata`. */
  autoMetadata?: boolean
  missingField?: MissingFieldBehaviour
  localeFallback?: LocaleFallback
  images?: ImagesConfig
  auth?: AuthConfig
  backend?: BackendConfig
  collections?: Record<string, CollectionSchema>
  /** Keyed by scope: `about`, `''` for the home page, `_global` for site-wide content. */
  pages?: Record<string, PageSchema>
  /**
   * Public address of the site, e.g. `https://example.com`. Needed when a proxy
   * sits in front of `next start`, which otherwise sees itself as `localhost`
   * and sends sign-in there. Falls back to `COPY_INK_SITE_URL`.
   */
  siteUrl?: string
  /** Mount point of copy-ink's route handler. Defaults to `/api/copy-ink`. */
  apiPath?: string
  /** Sign-in page path. Defaults to `/admin`. */
  adminPath?: string
}

/**
 * Identity helper that preserves literal types so collection names, field keys
 * and locales flow through to generated types and editor autocomplete.
 */
export function defineConfig<const T extends CopyInkConfig>(config: T): T {
  return config
}

export type {
  ResolvedCollection,
  ResolvedConfig,
  ResolvedPage,
} from './resolve.js'
export { resolveConfig, validateConfig } from './resolve.js'
