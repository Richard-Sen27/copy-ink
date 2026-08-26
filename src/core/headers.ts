/**
 * Header the middleware stamps with the request's pathname.
 *
 * It lives on its own because the middleware runs on the Edge runtime: taking
 * it from `server/runtime.js` pulled the content store — and `process.cwd()` —
 * into a bundle that has neither.
 */
export const PATH_HEADER = 'x-copy-ink-path'
