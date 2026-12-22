import { createCopyInkProxy, PATH_HEADER } from 'copy-ink/middleware'
import { NextResponse } from 'next/server'

/**
 * English lives at `/about`, German at `/de/about`. Both are served by
 * `app/[lang]`, so an address without a language is quietly given one.
 */
export const proxy = createCopyInkProxy({
  before(request) {
    const { pathname } = request.nextUrl
    const [first] = pathname.split('/').filter(Boolean)

    if (first === 'de' || first === 'admin' || first === 'api' || pathname.includes('.')) return undefined

    const url = request.nextUrl.clone()
    if (first === 'en') {
      url.pathname = pathname.slice('/en'.length) || '/'
      return NextResponse.redirect(url)
    }

    // The address as the visitor typed it is the one copy-ink should see.
    const headers = new Headers(request.headers)
    headers.set(PATH_HEADER, pathname)
    url.pathname = `/en${pathname === '/' ? '' : pathname}`
    return NextResponse.rewrite(url, { request: { headers } })
  },
})

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
