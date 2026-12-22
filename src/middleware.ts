import { NextResponse, type NextRequest } from 'next/server'
import { PATH_HEADER } from './core/headers.js'

export interface CopyInkMiddlewareOptions {
  /**
   * Runs first. A redirect or a finished response is sent as it is; a rewrite
   * or `NextResponse.next()` goes on to a page, so copy-ink's header is added.
   */
  readonly before?: (request: NextRequest) => NextResponse | undefined
}

const OVERRIDDEN = 'x-middleware-override-headers'
const OVERRIDE = 'x-middleware-request-'

/** Whether Next will render a page for this response rather than send it. */
function continues(response: NextResponse): boolean {
  return response.headers.has('x-middleware-rewrite') || response.headers.has('x-middleware-next')
}

/**
 * Next passes changed request headers on as response headers: one naming them
 * all, and one each. A response that changed some keeps its own and gains the
 * path; one that changed none gets the full set, because a header that is not
 * on the list is dropped from the request.
 */
function withPath(response: NextResponse, onward: NextResponse): NextResponse {
  const listed = response.headers.get(OVERRIDDEN)

  if (listed === null) {
    for (const [name, value] of onward.headers) {
      if (name === OVERRIDDEN || name.startsWith(OVERRIDE)) response.headers.set(name, value)
    }
    return response
  }

  // Set by hand already, by somebody who knows better which page this is.
  if (listed.split(',').includes(PATH_HEADER)) return response

  response.headers.set(OVERRIDDEN, listed === '' ? PATH_HEADER : `${listed},${PATH_HEADER}`)
  response.headers.set(`${OVERRIDE}${PATH_HEADER}`, onward.headers.get(`${OVERRIDE}${PATH_HEADER}`)!)
  return response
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
    if (early && !continues(early)) return early

    const headers = new Headers(request.headers)
    headers.set(PATH_HEADER, request.nextUrl.pathname)
    const onward = NextResponse.next({ request: { headers } })

    return early ? withPath(early, onward) : onward
  }
}

export const copyInkMiddleware = createCopyInkMiddleware()

/** The same handlers under the name Next 16 gave the file convention. */
export const createCopyInkProxy = createCopyInkMiddleware
export const copyInkProxy = copyInkMiddleware

export { PATH_HEADER }
