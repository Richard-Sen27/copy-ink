import { getAtPath } from '../core/path-expr.js'
import { resolveLocale, resolveRouteContext } from './route-context.js'
import { getRuntime } from './runtime.js'

export interface CopyMetadata {
  title?: string
  description?: string
  openGraph?: { title?: string; description?: string }
}

/**
 * Reads the `meta:` block from a route's content file.
 *
 * `meta` is reserved whether or not `autoMetadata` is on, so turning the flag
 * on later cannot silently start consuming a dev's own field.
 */
export async function getMetadata(options: { scope?: string; locale?: string } = {}): Promise<CopyMetadata> {
  const runtime = getRuntime()
  const scope =
    options.scope ?? (await resolveRouteContext(runtime, options.locale)).scope
  const locale = await resolveLocale(runtime, options.locale)

  const content = runtime.store.readWithFallback(scope, locale)
  const meta = content ? getAtPath(content.data, ['meta']) : undefined

  if (typeof meta !== 'object' || meta === null || Array.isArray(meta)) return {}

  const record = meta as Record<string, unknown>
  const title = typeof record.title === 'string' ? record.title : undefined
  const description = typeof record.description === 'string' ? record.description : undefined

  return {
    ...(title === undefined ? {} : { title }),
    ...(description === undefined ? {} : { description }),
    ...(title || description
      ? {
          openGraph: {
            ...(title === undefined ? {} : { title }),
            ...(description === undefined ? {} : { description }),
          },
        }
      : {}),
  }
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
