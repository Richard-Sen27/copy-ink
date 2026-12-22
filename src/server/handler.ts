import { LOCAL_AUTH_ID } from '../auth/local.js'
import { mayEdit, withAllowedEmails } from '../auth/types.js'
import { buildCommitMessage, buildFileChanges, commitSubject } from '../backend/apply.js'
import type { CommitResult } from '../backend/types.js'
import { parseSiteUrl } from '../config/resolve.js'
import { CopyInkError, isCopyInkError, type CopyInkErrorCode } from '../core/errors.js'
import { applyListOptions } from '../content/collections.js'
import { isRecord, localiseFields } from '../core/fields.js'
import type { PublishConflict, PublishRequest } from '../editor/types.js'
import { currentContent } from './current-content.js'
import { safeReturnPath } from './return-path.js'
import { getServices } from './services.js'
import { getRuntime, type CopyInkRuntime } from './runtime.js'
import { SESSION_COOKIE, toPublicSession, type CopyInkUser, type EditorSession } from './session.js'
import { itemTranslation, scopeContent, studioIndex } from './studio.js'

export { safeReturnPath } from './return-path.js'

const SITE_URL_ENV = 'COPY_INK_SITE_URL'

/** How often a publish looks again after losing a race for the branch. */
const MAX_PUBLISH_ATTEMPTS = 4

const STATE_COOKIE = 'copy-ink-oauth-state'
const RETURN_COOKIE = 'copy-ink-return-to'

interface CookieDirective {
  readonly name: string
  readonly value: string
  readonly maxAge?: number
}

function json(body: unknown, status = 200, cookies: readonly CookieDirective[] = []): Response {
  // Every answer here is about one signed-in person; no cache may keep it.
  const headers = new Headers({
    'content-type': 'application/json',
    'cache-control': 'private, no-store',
  })
  for (const cookie of cookies) headers.append('set-cookie', serialiseCookie(cookie))
  return new Response(JSON.stringify(body), { status, headers })
}

function redirect(location: string, cookies: readonly CookieDirective[] = []): Response {
  const headers = new Headers({ location, 'cache-control': 'private, no-store' })
  for (const cookie of cookies) headers.append('set-cookie', serialiseCookie(cookie))
  return new Response(null, { status: 302, headers })
}

function serialiseCookie({ name, value, maxAge }: CookieDirective): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax']
  if (process.env.NODE_ENV === 'production') parts.push('Secure')
  parts.push(`Max-Age=${maxAge ?? 0}`)
  return parts.join('; ')
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie')
  if (!header) return null

  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key !== name) continue

    try {
      return decodeURIComponent(rest.join('='))
    } catch {
      return null
    }
  }

  return null
}

function subPath(url: URL, apiPath: string): string {
  const path = url.pathname.startsWith(apiPath) ? url.pathname.slice(apiPath.length) : url.pathname
  // `trailingSlash: true` in next.config redirects every request to one.
  return path.replace(/\/+$/, '') || '/'
}

/**
 * The address a visitor uses. Behind a proxy `next start` builds `request.url`
 * from its own hostname, so the request alone would send sign-in to localhost.
 * Forwarded headers are not consulted: on a server reachable directly, anyone
 * can write them.
 */
function siteUrl(runtime: CopyInkRuntime, url: URL): string {
  if (runtime.config.siteUrl) return runtime.config.siteUrl

  const configured = process.env[SITE_URL_ENV]
  if (!configured) return url.origin

  const parsed = parseSiteUrl(configured)
  if (!parsed) {
    throw new CopyInkError('CONFIG_INVALID', `${SITE_URL_ENV} is not a full address, e.g. https://example.com.`)
  }
  return parsed
}

/**
 * Refuses a write another site asked for. `SameSite=Lax` already keeps the
 * session cookie from foreign sites, but a sibling subdomain counts as the same
 * site. Browsers always send at least one of these headers with a POST;
 * something that sends neither is not a browser, and has no cookie to abuse.
 */
function assertSameOrigin(request: Request, runtime: CopyInkRuntime, url: URL): void {
  const relation = request.headers.get('sec-fetch-site')
  if (relation === 'same-origin') return

  const origin = request.headers.get('origin')
  if (relation === null) {
    if (origin === null) return

    // Older browsers. The host the browser addressed is as good as the
    // configured one here: a page elsewhere cannot set either header.
    const hosts = [
      new URL(siteUrl(runtime, url)).host,
      request.headers.get('x-forwarded-host'),
      request.headers.get('host'),
    ]
    if (URL.canParse(origin) && hosts.includes(new URL(origin).host)) return
  }

  throw new CopyInkError('NOT_AUTHORISED', 'This request came from another site.')
}

function permitted(user: CopyInkUser, runtime: CopyInkRuntime): boolean {
  return mayEdit(user, runtime.config, getServices(runtime).auth?.id === LOCAL_AUTH_ID)
}

async function requireSession(
  request: Request,
  runtime: CopyInkRuntime,
): Promise<EditorSession> {
  const id = readCookie(request, SESSION_COOKIE)
  const session = id ? await runtime.sessions.get(id) : null

  if (!session) {
    throw new CopyInkError('NOT_AUTHENTICATED', 'Sign in to continue.')
  }

  if (!permitted(session.user, runtime)) {
    throw new CopyInkError('NOT_AUTHORISED', 'This account is not on the editor allowlist.')
  }

  return session
}

async function setDraftMode(enabled: boolean): Promise<void> {
  try {
    const { draftMode } = await import('next/headers')
    const draft = await draftMode()
    if (enabled) draft.enable()
    else draft.disable()
  } catch {
    // Outside a Next request context there is nothing to toggle.
  }
}

const STATUS_FOR: Partial<Record<CopyInkErrorCode, number>> = {
  NOT_AUTHENTICATED: 401,
  NOT_AUTHORISED: 403,
  STALE_BASE: 409,
  BACKEND_ERROR: 502,
}

export interface CopyInkRouteHandlers {
  GET(request: Request): Promise<Response>
  POST(request: Request): Promise<Response>
}

/**
 * Mount at `app/api/copy-ink/[...copyInk]/route.ts`:
 *
 * ```ts
 * import { createCopyInkHandler } from 'copy-ink/server'
 * import copyInk from '@/copy-ink.setup'
 *
 * export const { GET, POST } = createCopyInkHandler(copyInk)
 * export const runtime = 'nodejs'
 * ```
 *
 * Pass the runtime explicitly. A route handler is its own entry point with its
 * own module graph, so the root layout importing the setup module does not
 * register anything here.
 */
export function createCopyInkHandler(instance?: CopyInkRuntime): CopyInkRouteHandlers {
  const handle = async (request: Request): Promise<Response> => {
    const runtime = instance ?? getRuntime()
    const url = new URL(request.url)
    const path = subPath(url, runtime.config.apiPath)

    try {
      if (request.method !== 'GET') assertSameOrigin(request, runtime, url)

      switch (`${request.method} ${path}`) {
        case 'GET /auth/signin':
        case 'GET /auth/callback':
          try {
            return await (path === '/auth/signin' ? signIn : callback)(request, runtime, url)
          } catch (cause) {
            return signInProblem(cause, request, runtime, url)
          }
        case 'POST /auth/signout':
          return await signOut(request, runtime)
        case 'GET /session':
          return await sessionInfo(request, runtime)
        case 'GET /content':
          return await content(request, runtime, url)
        case 'GET /collections':
          return await collections(request, runtime, url)
        case 'GET /sitemap':
          return await sitemap(request, runtime, url)
        case 'GET /studio':
          return await studio(request, runtime, url)
        case 'POST /publish':
          return await publish(request, runtime)
        default:
          return json({ error: `Unknown copy-ink route "${path}".` }, 404)
      }
    } catch (cause) {
      if (isCopyInkError(cause)) {
        if (cause.code === 'BACKEND_ERROR') console.error('[copy-ink]', cause.message, cause.details)
        return json({ error: cause.message, code: cause.code }, STATUS_FOR[cause.code] ?? 400)
      }

      // Whatever this is, its message was written for a developer and may name
      // paths on the server. The log gets it; the browser does not.
      console.error('[copy-ink]', cause)
      return json({ error: 'Something went wrong. Try again in a moment.', code: 'UNKNOWN' }, 500)
    }
  }

  return { GET: handle, POST: handle }
}

async function signIn(request: Request, runtime: CopyInkRuntime, url: URL): Promise<Response> {
  const { auth } = getServices(runtime)

  if (!auth) {
    throw new CopyInkError(
      'CONFIG_INVALID',
      'No auth provider is configured. Set COPY_INK_GITHUB_CLIENT_ID and COPY_INK_GITHUB_CLIENT_SECRET.',
    )
  }

  const state = globalThis.crypto.randomUUID()
  const returnTo = safeReturnPath(url.searchParams.get('next'))
  const redirectUri = `${siteUrl(runtime, url)}${runtime.config.apiPath}/auth/callback`

  return redirect(auth.authorizeUrl({ redirectUri, state }), [
    { name: STATE_COOKIE, value: state, maxAge: 600 },
    { name: RETURN_COOKIE, value: returnTo, maxAge: 600 },
  ])
}

async function callback(request: Request, runtime: CopyInkRuntime, url: URL): Promise<Response> {
  const { auth } = getServices(runtime)
  if (!auth) throw new CopyInkError('CONFIG_INVALID', 'No auth provider is configured.')

  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const expected = readCookie(request, STATE_COOKIE)

  if (!code) throw new CopyInkError('NOT_AUTHENTICATED', 'Sign-in was cancelled.')
  if (!state || !expected || state !== expected) {
    throw new CopyInkError('NOT_AUTHENTICATED', 'Sign-in could not be verified. Try again.')
  }

  const redirectUri = `${siteUrl(runtime, url)}${runtime.config.apiPath}/auth/callback`
  const { token, user: identity } = await auth.exchange({ code, redirectUri })
  const user = withAllowedEmails(identity, runtime.config.auth.allowlist)

  if (!permitted(user, runtime)) {
    throw new CopyInkError(
      'NOT_AUTHORISED',
      `${user.login} is not on the editor allowlist for this site.`,
    )
  }

  const session = await runtime.sessions.create(user, token)
  await setDraftMode(true)

  const returnTo = safeReturnPath(readCookie(request, RETURN_COOKIE))

  return redirect(returnTo, [
    { name: SESSION_COOKIE, value: session.id, maxAge: Math.floor((session.expiresAt - Date.now()) / 1000) },
    { name: STATE_COOKIE, value: '', maxAge: 0 },
    { name: RETURN_COOKIE, value: '', maxAge: 0 },
  ])
}

/**
 * Sign-in is a page the browser navigates to, so an answer in JSON is what the
 * client would be left staring at. They go back to the sign-in screen, which
 * says what happened and still knows where they were heading.
 */
function signInProblem(
  cause: unknown,
  request: Request,
  runtime: CopyInkRuntime,
  url: URL,
): Response {
  if (!request.headers.get('accept')?.includes('text/html')) throw cause

  const code = isCopyInkError(cause) ? cause.code : null
  if (code !== 'NOT_AUTHENTICATED' && code !== 'NOT_AUTHORISED') console.error('[copy-ink]', cause)

  const error =
    code === 'NOT_AUTHORISED'
      ? 'not-allowed'
      : code !== 'NOT_AUTHENTICATED'
        ? 'unavailable'
        : url.searchParams.get('error') === 'access_denied'
          ? 'cancelled'
          : 'expired'

  const target = new URLSearchParams({ error })
  const next = url.searchParams.get('next') ?? readCookie(request, RETURN_COOKIE)
  if (next) target.set('next', safeReturnPath(next))

  return redirect(`${runtime.config.adminPath}?${target.toString()}`, [
    { name: STATE_COOKIE, value: '', maxAge: 0 },
    { name: RETURN_COOKIE, value: '', maxAge: 0 },
  ])
}

async function signOut(request: Request, runtime: CopyInkRuntime): Promise<Response> {
  const id = readCookie(request, SESSION_COOKIE)
  if (id) await runtime.sessions.destroy(id)
  await setDraftMode(false)

  return json({ ok: true }, 200, [{ name: SESSION_COOKIE, value: '', maxAge: 0 }])
}

async function sessionInfo(request: Request, runtime: CopyInkRuntime): Promise<Response> {
  const id = readCookie(request, SESSION_COOKIE)
  const session = id ? await runtime.sessions.get(id) : null
  const active = session && permitted(session.user, runtime) ? session : null
  return json({ session: active ? toPublicSession(active) : null })
}

async function content(request: Request, runtime: CopyInkRuntime, url: URL): Promise<Response> {
  await requireSession(request, runtime)

  const scope = url.searchParams.get('scope') ?? ''
  const locale = url.searchParams.get('locale') ?? runtime.config.defaultLocale
  runtime.store.assertLocale(locale)

  const { store } = await currentContent(runtime)
  return json(scopeContent(store, scope, locale))
}

async function collections(request: Request, runtime: CopyInkRuntime, url: URL): Promise<Response> {
  await requireSession(request, runtime)

  const name = url.searchParams.get('collection')
  const locale = url.searchParams.get('locale') ?? runtime.config.defaultLocale
  if (!name) throw new CopyInkError('UNKNOWN_COLLECTION', 'A `collection` parameter is required.')

  runtime.store.assertLocale(locale)
  const { store } = await currentContent(runtime)
  const collection = store.collection(name)

  const items = applyListOptions(
    store.listCollectionItemsWithFallback(name, locale),
    collection,
    { includeDrafts: true },
  )

  return json({
    locale,
    collection: {
      name: collection.name,
      label: collection.label,
      slugFrom: collection.slugFrom,
      path: collection.path,
      fields: localiseFields(collection.fields, locale),
    },
    items: items.map((item) => ({
      slug: item.slug,
      draft: item.draft,
      order: item.order,
      values: item.data,
      ...itemTranslation(item),
    })),
  })
}

async function sitemap(request: Request, runtime: CopyInkRuntime, url: URL): Promise<Response> {
  await requireSession(request, runtime)

  const locale = url.searchParams.get('locale') ?? runtime.config.defaultLocale
  runtime.store.assertLocale(locale)

  const { store } = await currentContent(runtime)
  return json({
    locale,
    scopes: store.listScopes(locale).map((entry) => ({
      scope: entry.scope,
      path: store.toRepoPath(entry.path),
    })),
  })
}

async function studio(request: Request, runtime: CopyInkRuntime, url: URL): Promise<Response> {
  await requireSession(request, runtime)

  const locale = url.searchParams.get('locale') ?? runtime.config.defaultLocale
  runtime.store.assertLocale(locale)

  return json(studioIndex(runtime, await currentContent(runtime), locale))
}

async function readPublishRequest(request: Request): Promise<PublishRequest> {
  const body: unknown = await request.json().catch(() => null)
  if (!isRecord(body)) throw new CopyInkError('INVALID_CHANGE', 'A publish request has to be a JSON object.')
  return body as unknown as PublishRequest
}

async function publish(request: Request, runtime: CopyInkRuntime): Promise<Response> {
  const session = await requireSession(request, runtime)
  const body = await readPublishRequest(request)

  if (!Array.isArray(body.changes) || body.changes.length === 0) {
    return json({ ok: false, error: 'Nothing to publish.', code: 'EMPTY' }, 400)
  }

  const { backend } = getServices(runtime)
  const { user } = session

  for (let attempt = 1; ; attempt += 1) {
    const { store, sha, current } = await currentContent(runtime)
    const { files, summary, conflicts } = buildFileChanges(body.changes, {
      store,
      config: runtime.config,
      detectConflicts: current,
    })

    if (conflicts.length > 0) return stale('Someone else changed this in the meantime.', conflicts)

    // Everything asked for is already so, for example because the same publish
    // was sent twice.
    if (files.length === 0) return json({ ok: true, commitSha: sha ?? body.baseSha ?? null })

    const result: CommitResult = await backend.commit(
      files,
      current ? sha : (body.baseSha ?? null),
      buildCommitMessage({ summary: commitSubject(body.message) ?? summary, user }),
      {
        name: user.name ?? user.login,
        email: user.email ?? `${user.login}@users.noreply.github.com`,
      },
    )

    if (result.ok) {
      runtime.store.invalidate()

      return json({
        ok: true,
        commitSha: result.sha,
        ...(result.url ? { url: result.url } : {}),
      })
    }

    if (result.code !== 'STALE_BASE') {
      return json({ ok: false, error: result.error, code: result.code }, 502)
    }

    // Lost a race for the branch. What won may have nothing to do with these
    // fields, so look at what is there now and decide again.
    if (!current || attempt === MAX_PUBLISH_ATTEMPTS) return stale(result.error, [])
  }
}

function stale(error: string, conflicts: readonly PublishConflict[]): Response {
  return json({ ok: false, error, code: 'STALE_BASE', conflicts }, 409)
}
