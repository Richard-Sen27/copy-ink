import { routeToScope } from '../core/paths.js'
import type { CopyInkRuntime } from './runtime.js'

export interface RouteContext {
  readonly scope: string
  readonly locale: string
}

/**
 * Resolves the current route server-side from the middleware header. Never
 * from `usePathname()`, which breaks with route groups, rewrites and locale
 * prefixes — and is unavailable in Server Components anyway.
 */
export async function resolveRouteContext(
  runtime: CopyInkRuntime,
  localeOverride?: string,
): Promise<RouteContext> {
  const pathname = await runtime.requestPath()

  const resolved = routeToScope(pathname ?? '/', {
    locales: runtime.config.locales,
    defaultLocale: runtime.config.defaultLocale,
  })

  return {
    scope: resolved.scope,
    locale: localeOverride ?? resolved.locale,
  }
}
