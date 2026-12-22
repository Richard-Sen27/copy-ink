import { NextResponse, type NextRequest } from 'next/server'
import { PATH_HEADER } from './core/headers.js'

export interface CopyInkMiddlewareOptions {
  /** Runs first; returning a response short-circuits copy-ink's header. */
  readonly before?: (request: NextRequest) => NextResponse | undefined
}

/**
 * Stamps the request pathname onto a header so Server Components can resolve
 * the current route without `usePathname()` — which is unavailable on the
 * server and breaks with route groups, rewrites and locale prefixes.
 *
 * ```ts
 * // proxy.ts — Next 16 and later
 * export { copyInkProxy as proxy } from 'copy-ink/middleware'
 *
 * // middleware.ts — Next 15
 * export { copyInkMiddleware as middleware } from 'copy-ink/middleware'
 *
 * // either way
 * export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] }
 * ```
 */
export function createCopyInkMiddleware(options: CopyInkMiddlewareOptions = {}) {
  return function copyInkMiddleware(request: NextRequest): NextResponse {
    const early = options.before?.(request)
    if (early) return early

    const headers = new Headers(request.headers)
    headers.set(PATH_HEADER, request.nextUrl.pathname)

    return NextResponse.next({ request: { headers } })
  }
}

export const copyInkMiddleware = createCopyInkMiddleware()

/** The same handlers under the name Next 16 gave the file convention. */
export const createCopyInkProxy = createCopyInkMiddleware
export const copyInkProxy = copyInkMiddleware

export { PATH_HEADER }
