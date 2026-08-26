import type { ResolvedConfig } from '../config/resolve.js'
import type { ContentStore } from '../content/store.js'
import { CopyInkError } from '../core/errors.js'
import { hostOf, isAllowedHost, isRemoteSrc } from '../core/images.js'
import { isSafeRepoPath, normaliseScope } from '../core/paths.js'
import { isValidSlug } from '../core/slug.js'
import type { Change, ImageChange } from '../editor/types.js'

export interface ValidateContext {
  readonly store: ContentStore
  readonly config: ResolvedConfig
}

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/

/** Decoded size of a base64 payload, without decoding it. */
export function base64ByteLength(data: string): number {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  return Math.floor((data.length * 3) / 4) - padding
}

function assertSlug(slug: string, collection: string): void {
  if (!isValidSlug(slug)) {
    throw new CopyInkError('INVALID_SLUG', `"${slug}" is not a valid slug.`, { slug, collection })
  }
}

/**
 * The `src` written into the YAML. A remote source has to clear the same host
 * allowlist the editor applies at paste time — that check lives in the browser,
 * and the browser is the thing being validated.
 */
function assertImageSource(change: ImageChange, config: ResolvedConfig): void {
  const src = change.filename

  if (src === '') {
    throw new CopyInkError('UPLOAD_REJECTED', 'An image change carries no source.', {
      field: change.field,
    })
  }

  if (isRemoteSrc(src)) {
    const host = hostOf(src)

    if (!host || !isAllowedHost(host, config.images.allowedHosts)) {
      throw new CopyInkError(
        'UPLOAD_REJECTED',
        `Images from ${host ?? 'that URL'} are not allowed. Permitted hosts: ${config.images.allowedHosts.join(', ') || '(none)'}.`,
        { host, field: change.field },
      )
    }

    return
  }

  // Local: either a path into `public/` or a name inside the scope's mirror.
  if (!isSafeRepoPath(src.startsWith('/') ? src.slice(1) : src)) {
    throw new CopyInkError('UPLOAD_REJECTED', `Image source "${src}" is not a usable path.`, {
      src,
      field: change.field,
    })
  }
}

/** Where the bytes land. Uploads may only ever be written into the mirror. */
function assertUploadTarget(change: ImageChange, config: ResolvedConfig): void {
  if (change.data === '' && change.path === '') return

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

  const mirror = config.imageMirror
  if (change.path !== mirror && !change.path.startsWith(`${mirror}/`)) {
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
}

/**
 * Checks one change before any path is built from it.
 *
 * `scope` was already normalised on the way to a file path, but `locale`,
 * `slug` and an upload's `path` were not — each is joined straight into a
 * filesystem path, so each is checked here.
 */
function assertChange(change: Change, ctx: ValidateContext): void {
  const { store, config } = ctx

  switch (change.kind) {
    case 'field':
      store.assertLocale(change.locale)
      normaliseScope(change.scope)
      return

    case 'image':
      store.assertLocale(change.locale)
      normaliseScope(change.scope)
      assertImageSource(change, config)
      assertUploadTarget(change, config)
      return

    case 'item-create':
    case 'item-delete':
    case 'item-draft':
      store.assertLocale(change.locale)
      store.collection(change.collection)
      assertSlug(change.slug, change.collection)
      return

    case 'item-reorder':
      store.assertLocale(change.locale)
      store.collection(change.collection)
      for (const slug of change.order) assertSlug(slug, change.collection)
      return

    default:
      throw new CopyInkError(
        'INVALID_CHANGE',
        `Unknown change kind "${String((change as { kind?: unknown }).kind)}".`,
      )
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

/** Last line: no file write may leave the repository, whatever built the path. */
export function assertSafeWritePath(path: string): void {
  if (!isSafeRepoPath(path)) {
    throw new CopyInkError('UNSAFE_PATH', `Refusing to write outside the repository: "${path}".`, {
      path,
    })
  }
}
