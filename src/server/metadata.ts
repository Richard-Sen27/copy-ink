import type { Metadata } from 'next'
import { isImageNode, resolveImage } from '../core/images.js'
import { META_KEYS } from '../core/naming.js'
import { getAtPath, isPlainObject } from '../core/path-expr.js'
import type { KnownLocale, KnownScope } from '../types/registry.js'
import { resolveLocale, resolveRouteContext } from './route-context.js'
import { getRuntime, type CopyInkRuntime } from './runtime.js'

export interface CopyMetadata extends Omit<Metadata, 'title' | 'description' | 'openGraph'> {
  title?: string
  description?: string
  openGraph?: NonNullable<Metadata['openGraph']>
}

/**
 * Turns image nodes into the `{ url, alt, width, height }` Next expects, so a
 * social image is written, resolved and translated like any other image.
 */
function resolveImages(value: unknown, runtime: CopyInkRuntime, scope: string, locale: string): unknown {
  if (Array.isArray(value)) return value.map((entry) => resolveImages(entry, runtime, scope, locale))

  if (isImageNode(value)) {
    const { store, config } = runtime
    const image = resolveImage({
      node: value,
      mirror: store.mirrorFor(scope, locale),
      defaultMirror: store.mirrorFor(scope, config.defaultLocale),
      allowedHosts: config.images.allowedHosts,
      exists: (path) => store.imageExists(path),
    })

    return {
      url: image.src,
      ...(image.alt === '' ? {} : { alt: image.alt }),
      ...(image.width === null ? {} : { width: image.width }),
      ...(image.height === null ? {} : { height: image.height }),
    }
  }

  if (!isPlainObject(value)) return value

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, resolveImages(entry, runtime, scope, locale)]),
  )
}

/** YAML reads a page called 2026 as a number; a title is text either way. */
function asText(value: unknown): string | undefined {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined
}

/**
 * Reads the `meta:` block from a route's content file.
 *
 * Title and description are mirrored into `openGraph`, where anything written
 * explicitly wins; the other keys go to Next as they are.
 *
 * `meta` is reserved whether or not `autoMetadata` is on, so turning the flag
 * on later cannot silently start consuming a dev's own field.
 */
export async function getMetadata(
  options: { scope?: KnownScope; locale?: KnownLocale } = {},
): Promise<CopyMetadata> {
  const runtime = getRuntime()
  const scope =
    options.scope ?? (await resolveRouteContext(runtime, options.locale)).scope
  const locale = await resolveLocale(runtime, options.locale)

  const content = runtime.store.readWithFallback(scope, locale)
  const meta = content ? getAtPath(content.data, ['meta']) : undefined

  if (!isPlainObject(meta)) return {}

  const out: Record<string, unknown> = {}
  for (const key of META_KEYS) {
    const value = Object.hasOwn(meta, key) ? meta[key] : undefined
    if (value !== undefined && value !== null) out[key] = resolveImages(value, runtime, scope, locale)
  }

  for (const key of ['title', 'description']) {
    const text = asText(out[key])
    if (text === undefined) delete out[key]
    else out[key] = text
  }

  const openGraph = {
    ...(out.title ? { title: out.title } : {}),
    ...(out.description ? { description: out.description } : {}),
    ...(isPlainObject(out.openGraph) ? out.openGraph : {}),
  }

  if (Object.keys(openGraph).length > 0) out.openGraph = openGraph
  else delete out.openGraph

  return out as CopyMetadata
}

/**
 * Drop-in `generateMetadata` for a page whose `meta:` block should become its
 * title and description:
 *
 * ```ts
 * export { generateMetadata } from 'copy-ink/server'
 * ```
 *
 * This is as automatic as Next allows — a page must export the function itself.
 */
export async function generateMetadata(): Promise<CopyMetadata> {
  return getMetadata()
}
