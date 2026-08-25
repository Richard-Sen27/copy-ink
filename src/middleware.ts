import { NextResponse, type NextRequest } from 'next/server'
import { PATH_HEADER } from './server/runtime.js'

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
 * // middleware.ts
 * export { copyInkMiddleware as middleware } from 'copy-ink/middleware'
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

export { PATH_HEADER }
