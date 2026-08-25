import { getAtPath } from '../core/path-expr.js'
import { resolveRouteContext } from './route-context.js'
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
  const route = await resolveRouteContext(runtime, options.locale)
  const scope = options.scope ?? route.scope

  const content = runtime.store.readWithFallback(scope, route.locale)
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
