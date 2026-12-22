import type { FieldSchema } from '../config/index.js'
import type { ResolvedConfig } from '../config/resolve.js'
import type { ContentStore } from '../content/store.js'
import { CopyInkError } from '../core/errors.js'
import {
  coerceValue,
  inferSchema,
  isLockedBy,
  isRecord,
  isReservedKey,
  labelFor,
  readPath,
  validateValue,
  type FieldValue,
} from '../core/fields.js'
import { hostOf, isAllowedHost, isImageNode, isRemoteSrc } from '../core/images.js'
import { parseFieldPath } from '../core/path-expr.js'
import { GLOBAL_SCOPE, isSafeRepoPath, normaliseScope } from '../core/paths.js'
import { isValidSlug } from '../core/slug.js'
import type { Change, ImageChange } from '../editor/types.js'

export interface ValidateContext {
  readonly store: ContentStore
  readonly config: ResolvedConfig
}

const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

/** Decoded size of a base64 payload, without decoding it. */
export function base64ByteLength(data: string): number {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  return Math.floor((data.length * 3) / 4) - padding
}

/** The first bytes each accepted image format starts with, as Latin-1 text. */
const IMAGE_SIGNATURES: ReadonlyArray<{ readonly extensions: readonly string[]; readonly test: RegExp }> = [
  { extensions: ['png'], test: /^\u0089PNG\r\n\u001a\n/ },
  { extensions: ['jpg', 'jpeg'], test: /^\u00ff\u00d8\u00ff/ },
  { extensions: ['gif'], test: /^GIF8[79]a/ },
  { extensions: ['webp'], test: /^RIFF[\s\S]{4}WEBP/ },
  { extensions: ['avif'], test: /^[\s\S]{4}ftyp(?:avif|avis|mif1|msf1)/ },
]

/**
 * `public/` is served from the site's own origin, so an upload that is not
 * really an image — an HTML page, an SVG with a script in it — would run there
 * with the site's cookies. Both the name and the bytes have to agree.
 */
function assertImageFile(path: string, data: string): void {
  const extension = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? ''
  const format = IMAGE_SIGNATURES.find((entry) => entry.extensions.includes(extension))

  // 24 base64 characters decode to 18 bytes, enough for every signature.
  if (!format || !format.test.test(atob(data.slice(0, 24)))) {
    throw new CopyInkError(
      'UPLOAD_REJECTED',
      'That file is not a supported image. Use PNG, JPEG, WebP, AVIF or GIF.',
      { path },
    )
  }
}

function invalid(message: string): never {
  throw new CopyInkError('INVALID_CHANGE', message)
}

function assertStrings(change: Record<string, unknown>, keys: readonly string[]): void {
  for (const key of keys) {
    if (typeof change[key] !== 'string') invalid(`A "${String(change.kind)}" change needs a text "${key}".`)
  }
}

/**
 * An existing item may be called anything a file can be — `My_Post.yml` is a
 * developer's to name. It is matched against the directory listing, so nothing
 * with path meaning can get through as a name.
 */
function assertSlug(slug: string, collection: string, locale: string, store: ContentStore): void {
  if (isValidSlug(slug)) return

  const locales = new Set([locale, store.config.defaultLocale])
  for (const entry of locales) {
    if (store.listCollectionFiles(collection, entry).some((file) => file.slug === slug)) return
  }

  throw new CopyInkError('INVALID_SLUG', `"${slug}" is not a valid slug.`, { slug, collection })
}

function assertNewSlug(slug: string, collection: string): void {
  if (!isValidSlug(slug)) {
    throw new CopyInkError('INVALID_SLUG', `"${slug}" is not a valid slug.`, { slug, collection })
  }
}

/**
 * The `src` written into the YAML. A remote source has to clear the same host
 * allowlist the editor applies at paste time — that check lives in the browser,
 * and the browser is the thing being validated.
 */
export function assertImageSource(src: string, field: string, config: ResolvedConfig): void {
  if (src === '') {
    throw new CopyInkError('UPLOAD_REJECTED', 'An image change carries no source.', { field })
  }

  if (isRemoteSrc(src)) {
    const host = hostOf(src)

    if (!host || !isAllowedHost(host, config.images.allowedHosts)) {
      throw new CopyInkError(
        'UPLOAD_REJECTED',
        `Images from ${host ?? 'that URL'} are not allowed. Permitted hosts: ${config.images.allowedHosts.join(', ') || '(none)'}.`,
        { host, field },
      )
    }

    return
  }

  // Local: either a path into `public/` or a name inside the scope's mirror.
  if (!isSafeRepoPath(src.startsWith('/') ? src.slice(1) : src)) {
    throw new CopyInkError('UPLOAD_REJECTED', `Image source "${src}" is not a usable path.`, {
      src,
      field,
    })
  }
}

/** Where the bytes land. Uploads may only ever be written into the mirror. */
function assertUploadTarget(change: ImageChange, { config, store }: ValidateContext): void {
  if (change.data === '' && change.path === '' && !change.uploadOnly) return

  if (change.data === '' || change.path === '') {
    throw new CopyInkError('UPLOAD_REJECTED', 'An upload needs both a path and its data.', {
      field: change.field,
    })
  }

  if (!isSafeRepoPath(change.path)) {
    throw new CopyInkError('UNSAFE_PATH', `Upload path "${change.path}" escapes the repository.`, {
      path: change.path,
    })
  }

  // Never the mirror itself, nor a folder in it: git would replace the whole
  // directory, and every image in it, with one file.
  const mirror = config.imageMirror
  if (!change.path.startsWith(`${mirror}/`) || store.isDirectory(store.publicPath(change.path))) {
    throw new CopyInkError('UNSAFE_PATH', `Uploads may only be written inside "${mirror}/".`, {
      path: change.path,
      mirror,
    })
  }

  if (!BASE64.test(change.data)) {
    throw new CopyInkError('UPLOAD_REJECTED', 'Upload data is not base64.', { path: change.path })
  }

  const bytes = base64ByteLength(change.data)
  if (bytes > config.images.maxUploadBytes) {
    throw new CopyInkError(
      'UPLOAD_REJECTED',
      `That image is ${bytes} bytes; the limit is ${config.images.maxUploadBytes}.`,
      { bytes, limit: config.images.maxUploadBytes },
    )
  }

  assertImageFile(change.path, change.data)
}

/**
 * A scope a client may write to: a page, site-wide content or a collection
 * item. Never another locale's folder by the back door, nor an internal file.
 */
function assertWritableScope(scope: string, { store, config }: ValidateContext): void {
  const normalised = normaliseScope(scope)
  if (normalised === GLOBAL_SCOPE || store.itemForScope(normalised)) return

  const segments = normalised.split('/')
  if (segments.some((segment) => segment.startsWith('_')) || config.locales.includes(segments[0]!)) {
    throw new CopyInkError('INVALID_SCOPE', `"${scope}" is not a page that can be edited.`, { scope })
  }
}

/**
 * Checks one change before any path is built from it.
 *
 * `scope` was already normalised on the way to a file path, but `locale`,
 * `slug` and an upload's `path` were not — each is joined straight into a
 * filesystem path, so each is checked here.
 */
function assertChange(change: unknown, ctx: ValidateContext): void {
  const { store } = ctx

  if (!isRecord(change)) invalid('A change has to be an object.')
  const typed = change as unknown as Change

  switch (typed.kind) {
    case 'field':
    case 'image': {
      assertStrings(change, ['scope', 'locale', 'field'])
      store.assertLocale(typed.locale)
      assertWritableScope(typed.scope, ctx)

      if (parseFieldPath(typed.field).some(isReservedKey)) {
        throw new CopyInkError('INVALID_FIELD_PATH', `"${typed.field}" is not a field that can be edited.`, {
          field: typed.field,
        })
      }

      if (typed.kind === 'image') {
        assertStrings(change, ['path', 'filename', 'alt', 'data'])
        if (![typed.width, typed.height].every((size) => Number.isFinite(size) && size >= 0)) {
          invalid('An image change needs a numeric width and height.')
        }
        assertUploadTarget(typed, ctx)
      } else if (!('after' in change)) {
        invalid('A "field" change needs an "after".')
      }
      return
    }

    case 'item-create':
      assertStrings(change, ['collection', 'locale', 'slug'])
      store.assertLocale(typed.locale)
      store.collection(typed.collection)
      assertNewSlug(typed.slug, typed.collection)
      if (!isRecord(typed.values)) invalid('A new item needs its values.')
      return

    case 'item-delete':
    case 'item-draft':
    case 'item-rename':
      assertStrings(change, ['collection', 'locale', 'slug'])
      store.assertLocale(typed.locale)
      store.collection(typed.collection)
      assertSlug(typed.slug, typed.collection, typed.locale, store)

      if (typed.kind === 'item-draft' && typeof typed.draft !== 'boolean') {
        invalid('An "item-draft" change needs a true or false "draft".')
      }
      if (typed.kind === 'item-rename') {
        assertStrings(change, ['nextSlug'])
        assertNewSlug(typed.nextSlug, typed.collection)
      }
      return

    case 'item-reorder':
      assertStrings(change, ['collection', 'locale'])
      store.assertLocale(typed.locale)
      store.collection(typed.collection)
      if (!Array.isArray(typed.order) || typed.order.some((slug) => typeof slug !== 'string')) {
        invalid('An "item-reorder" change needs a list of slugs.')
      }
      for (const slug of typed.order) assertSlug(slug, typed.collection, typed.locale, store)
      return

    default:
      invalid(`Unknown change kind "${String(change.kind)}".`)
  }
}

/**
 * Validates a whole publish request.
 *
 * A signed-in client is trusted with content, not with the repository — and
 * everything here arrives as JSON from a browser, so none of it is trusted on
 * arrival. Rejecting the request wholesale keeps a commit from being half
 * applied.
 */
export function assertPublishable(changes: readonly Change[], ctx: ValidateContext): void {
  for (const change of changes) assertChange(change, ctx)
}

/** Every image `src` inside a value, however deep. */
function imageSources(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (isImageNode(value)) out.add(value.src)
  else if (Array.isArray(value)) for (const entry of value) imageSources(entry, out)
  else if (isRecord(value)) for (const entry of Object.values(value)) imageSources(entry, out)
  return out
}

/** The fields a developer declared for a scope: a collection's, or a page's. */
export function declaredFields(
  scope: string,
  { store, config }: ValidateContext,
): { readonly item: boolean; readonly fields: Readonly<Record<string, FieldSchema>> } {
  const item = store.itemForScope(scope)
  if (item) return { item: true, fields: store.collection(item.collection).fields }

  const page = Object.hasOwn(config.pages, scope) ? config.pages[scope] : undefined
  return { item: false, fields: page?.fields ?? {} }
}

export interface FieldTarget {
  readonly scope: string
  readonly field: string
  /** The scope's own content, before this publish touched it. */
  readonly data: Record<string, unknown>
  /** The default locale's content, standing in for what this locale lacks. */
  readonly fallback: Record<string, unknown>
}

/** Enforces `_locked` and `editable: false`, which the editor only displays. */
export function assertUnlocked(target: FieldTarget, ctx: ValidateContext): void {
  const { fields } = declaredFields(target.scope, ctx)

  const declared = Object.entries(fields)
    .filter(([, schema]) => schema.editable === false)
    .map(([path]) => path)

  if (
    isLockedBy(declared, target.field) ||
    isLockedBy(target.data._locked, target.field) ||
    // A translation starts out as an empty file, which must not unlock it.
    isLockedBy(target.fallback._locked, target.field)
  ) {
    throw new CopyInkError('FIELD_LOCKED', `"${labelFor(target.field)}" is locked and cannot be edited.`, {
      scope: target.scope,
      field: target.field,
    })
  }
}

function rejectValue(field: string, label: string, problem: string): never {
  throw new CopyInkError('INVALID_VALUE', `${label}: ${problem}`, { field })
}

/**
 * The schema a write has to satisfy: the declared one, else whatever the
 * current value implies. A field nobody has written yet is plain text, because
 * that is all `<Copy>` can render.
 */
export function schemaForWrite(target: FieldTarget, after: unknown, ctx: ValidateContext): FieldSchema {
  const { scope, field, data, fallback } = target
  const segments = parseFieldPath(field)
  const { fields } = declaredFields(scope, ctx)

  if (Object.hasOwn(fields, field)) return fields[field]!

  const own = readPath(data, segments)
  const current = own === undefined || own === null ? readPath(fallback, segments) : own

  for (let depth = 1; depth < segments.length; depth += 1) {
    const path = segments.slice(0, depth)
    const parent = readPath(data, path) ?? readPath(fallback, path)
    const declared = Object.hasOwn(fields, path.join('.')) ? fields[path.join('.')] : undefined

    // Reaching inside an image would sidestep the checks on its source; its
    // description is the one part that is just text.
    if (declared?.type === 'image' || isImageNode(parent)) {
      if (depth === segments.length - 1 && segments[depth] === 'alt') return { type: 'text' }
      rejectValue(field, labelFor(field), 'Edit the image as a whole.')
    }

    if (declared || (parent !== undefined && parent !== null && (!isRecord(parent) || '_type' in parent))) {
      rejectValue(field, labelFor(field), 'There is nothing to edit inside this field.')
    }
  }

  if (current === undefined || current === null) return { type: 'text' }

  // An emptied list has nothing left to infer its entries from.
  const sample = Array.isArray(current) && current.length === 0 && Array.isArray(after) ? after : current
  const schema = inferSchema(sample)
  if (!schema) rejectValue(field, labelFor(field), 'This can only be changed by your developer.')
  return schema
}

/** Coerces and checks one value, images included, and returns what to store. */
export function checkedValue(
  schema: FieldSchema,
  value: unknown,
  where: { readonly field: string; readonly current: unknown },
  config: ResolvedConfig,
): FieldValue {
  const coerced = coerceValue(schema, value)
  const problem = validateValue(schema, coerced)
  if (problem) rejectValue(where.field, labelFor(where.field, schema), problem)

  // A source the developer put there may be described anew without its host
  // having to be one a client could have chosen.
  const known = imageSources(where.current)
  for (const src of imageSources(coerced)) {
    if (!known.has(src)) assertImageSource(src, where.field, config)
  }

  return coerced
}

/** Checks a new item against its collection and returns the values to store. */
export function checkedItemValues(
  collection: string,
  values: Record<string, unknown>,
  { store, config }: ValidateContext,
): Record<string, FieldValue> {
  const { fields } = store.collection(collection)
  const out: Record<string, FieldValue> = {}

  for (const [key, value] of Object.entries(values)) {
    // The one reserved key a client sets: "save as a draft".
    if (key === '_draft') {
      if (value === true) out._draft = true
      else if (value !== false) invalid('"_draft" has to be true or false.')
      continue
    }

    const schema = Object.hasOwn(fields, key) ? fields[key] : undefined
    if (!schema) invalid(`"${key}" is not a field of "${collection}".`)
    if (schema.editable === false) {
      throw new CopyInkError('FIELD_LOCKED', `"${labelFor(key, schema)}" is locked and cannot be edited.`, {
        collection,
        field: key,
      })
    }

    const checked = checkedValue(schema, value, { field: key, current: undefined }, config)
    if (checked !== null && checked !== '') out[key] = checked
  }

  return out
}

/** Last line: no file write may leave the repository, whatever built the path. */
export function assertSafeWritePath(path: string): void {
  if (!isSafeRepoPath(path)) {
    throw new CopyInkError('UNSAFE_PATH', `Refusing to write outside the repository: "${path}".`, {
      path,
    })
  }
}
