// The reason this fixture exists: middleware runs on the Edge runtime, and a
// unit test cannot tell you whether this module loads there.
export { copyInkMiddleware as middleware } from 'copy-ink/middleware'

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
