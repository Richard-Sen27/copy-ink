import { LOCAL_AUTH_ID } from '../auth/local.js'
import { isAllowed } from '../auth/types.js'
import { buildCommitMessage, buildFileChanges } from '../backend/apply.js'
import { CopyInkError, isCopyInkError } from '../core/errors.js'
import { applyListOptions } from '../content/collections.js'
import type { PublishRequest } from '../editor/types.js'
import { getServices } from './services.js'
import { getRuntime, type CopyInkRuntime } from './runtime.js'
import { SESSION_COOKIE, toPublicSession, type EditorSession } from './session.js'

const STATE_COOKIE = 'copy-ink-oauth-state'
const RETURN_COOKIE = 'copy-ink-return-to'

interface CookieDirective {
  readonly name: string
  readonly value: string
  readonly maxAge?: number
}

function json(body: unknown, status = 200, cookies: readonly CookieDirective[] = []): Response {
  const headers = new Headers({ 'content-type': 'application/json' })
  for (const cookie of cookies) headers.append('set-cookie', serialiseCookie(cookie))
  return new Response(JSON.stringify(body), { status, headers })
}

function redirect(location: string, cookies: readonly CookieDirective[] = []): Response {
  const headers = new Headers({ location })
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
    if (key === name) return decodeURIComponent(rest.join('='))
  }

  return null
}

/** Keeps a post-sign-in redirect on this site — never an attacker's. */
export function safeReturnPath(candidate: string | null): string {
  if (!candidate) return '/'
  if (!candidate.startsWith('/')) return '/'

  // `//evil.com` is protocol-relative, and browsers normalise a backslash to a
  // slash before resolving — so `/\evil.com` reaches the same host. Sign-in is
  // exactly the moment a client would trust wherever they land.
  const second = candidate[1]
  if (second === '/' || second === '\\') return '/'

  // A control character could split the Location header.
  if (/[\u0000-\u001f\u007f]/.test(candidate)) return '/'

  return candidate
}

function subPath(url: URL, apiPath: string): string {
  return url.pathname.startsWith(apiPath) ? url.pathname.slice(apiPath.length) || '/' : url.pathname
}

/** Local dev signs itself in, so there is no identity to check against a list. */
function allowlistFor(runtime: CopyInkRuntime): readonly string[] | null {
  return getServices(runtime).auth?.id === LOCAL_AUTH_ID ? null : runtime.config.auth.allowlist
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

  const allowlist = allowlistFor(runtime)
  if (allowlist && !isAllowed(session.user, allowlist)) {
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
      switch (`${request.method} ${path}`) {
        case 'GET /auth/signin':
          return await signIn(request, runtime, url)
        case 'GET /auth/callback':
          return await callback(request, runtime, url)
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
        case 'POST /publish':
          return await publish(request, runtime)
        default:
          return json({ error: `Unknown copy-ink route "${path}".` }, 404)
      }
    } catch (cause) {
      if (isCopyInkError(cause)) {
        const status =
          cause.code === 'NOT_AUTHENTICATED' ? 401 : cause.code === 'NOT_AUTHORISED' ? 403 : 400
        return json({ error: cause.message, code: cause.code }, status)
      }

      return json(
        { error: cause instanceof Error ? cause.message : 'Unexpected error.', code: 'UNKNOWN' },
        500,
      )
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
  const redirectUri = `${url.origin}${runtime.config.apiPath}/auth/callback`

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

  const redirectUri = `${url.origin}${runtime.config.apiPath}/auth/callback`
  const { token, user } = await auth.exchange({ code, redirectUri })

  const allowlist = allowlistFor(runtime)
  if (allowlist && !isAllowed(user, allowlist)) {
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

async function signOut(request: Request, runtime: CopyInkRuntime): Promise<Response> {
  const id = readCookie(request, SESSION_COOKIE)
  if (id) await runtime.sessions.destroy(id)
  await setDraftMode(false)

  return json({ ok: true }, 200, [{ name: SESSION_COOKIE, value: '', maxAge: 0 }])
}

async function sessionInfo(request: Request, runtime: CopyInkRuntime): Promise<Response> {
  const id = readCookie(request, SESSION_COOKIE)
  const session = id ? await runtime.sessions.get(id) : null
  return json({ session: session ? toPublicSession(session) : null })
}

async function content(request: Request, runtime: CopyInkRuntime, url: URL): Promise<Response> {
  await requireSession(request, runtime)

  const scope = url.searchParams.get('scope') ?? ''
  const locale = url.searchParams.get('locale') ?? runtime.config.defaultLocale
  runtime.store.assertLocale(locale)

  const found = runtime.store.read(scope, locale)

  return json({
    scope,
    locale,
    exists: found !== null,
    data: found?.data ?? {},
  })
}

async function collections(request: Request, runtime: CopyInkRuntime, url: URL): Promise<Response> {
  await requireSession(request, runtime)

  const name = url.searchParams.get('collection')
  const locale = url.searchParams.get('locale') ?? runtime.config.defaultLocale
  if (!name) throw new CopyInkError('UNKNOWN_COLLECTION', 'A `collection` parameter is required.')

  runtime.store.assertLocale(locale)
  const collection = runtime.store.collection(name)

  const items = applyListOptions(
    runtime.store.listCollectionItems(name, locale),
    collection,
    { includeDrafts: true },
  )

  return json({
    locale,
    collection: {
      name: collection.name,
      label: collection.label,
      slugFrom: collection.slugFrom,
      fields: collection.fields,
    },
    items: items.map((item) => ({
      slug: item.slug,
      draft: item.draft,
      order: item.order,
      values: item.data,
    })),
  })
}

async function sitemap(request: Request, runtime: CopyInkRuntime, url: URL): Promise<Response> {
  await requireSession(request, runtime)

  const locale = url.searchParams.get('locale') ?? runtime.config.defaultLocale
  runtime.store.assertLocale(locale)

  return json({
    locale,
    scopes: runtime.store.listScopes(locale).map((entry) => ({
      scope: entry.scope,
      path: runtime.store.toRepoPath(entry.path),
    })),
  })
}

async function publish(request: Request, runtime: CopyInkRuntime): Promise<Response> {
  const session = await requireSession(request, runtime)
  const body = (await request.json()) as PublishRequest

  if (!Array.isArray(body.changes) || body.changes.length === 0) {
    return json({ ok: false, error: 'Nothing to publish.', code: 'EMPTY' }, 400)
  }

  const { backend } = getServices(runtime)
  const { files, summary } = buildFileChanges(body.changes, {
    store: runtime.store,
    config: runtime.config,
  })

  const result = await backend.commit(
    files,
    body.baseSha ?? null,
    body.message ?? buildCommitMessage({ summary, user: session.user }),
    {
      name: session.user.name ?? session.user.login,
      email: session.user.email ?? `${session.user.login}@users.noreply.github.com`,
    },
  )

  if (!result.ok) {
    return json({ ok: false, error: result.error, code: result.code }, result.code === 'STALE_BASE' ? 409 : 502)
  }

  runtime.store.invalidate()

  return json({
    ok: true,
    commitSha: result.sha,
    ...(result.url ? { url: result.url } : {}),
  })
}
