import { routeToScope } from '../core/paths.js'
import { requestLocale } from './request-defaults.js'
import type { CopyInkRuntime } from './runtime.js'

/**
 * Resolves just the locale, without reading the request when it does not have
 * to.
 *
 * `headers()` opts a route out of static prerendering, so a single-locale site
 * — or any field given an explicit `locale` — must never pay for it. Only a
 * multi-locale site with no other signal actually needs the request path.
 */
export async function resolveLocale(
  runtime: CopyInkRuntime,
  override?: string,
  contextLocale?: string,
): Promise<string> {
  if (override) return override
  if (contextLocale) return contextLocale

  const named = requestLocale()
  if (named) return named
  if (runtime.config.locales.length === 1) return runtime.config.defaultLocale

  return (await resolveRouteContext(runtime)).locale
}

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
    locale: localeOverride ?? requestLocale() ?? resolved.locale,
  }
}
