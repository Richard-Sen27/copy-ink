import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthProvider } from '../../src/auth/types.js'
import type { ContentBackend } from '../../src/backend/types.js'
import { createCopyInkHandler, safeReturnPath } from '../../src/server/handler.js'
import { resetRuntime, type CopyInkRuntime } from '../../src/server/runtime.js'
import { resetServices, setServices } from '../../src/server/services.js'
import { SESSION_COOKIE } from '../../src/server/session.js'
import { SignedSessionStore } from '../../src/server/signed-sessions.js'
import { createTestRuntime, testUser } from '../helpers/runtime.js'

const ORIGIN = 'https://site.test'

let runtime: CopyInkRuntime
let handler: ReturnType<typeof createCopyInkHandler>
let backend: ContentBackend & { commit: ReturnType<typeof vi.fn> }
let auth: AuthProvider
let sessionId: string

function makeBackend() {
  return {
    name: 'fake',
    read: vi.fn(async () => new Uint8Array()),
    list: vi.fn(async () => []),
    headSha: vi.fn(async () => 'head-sha'),
    commit: vi.fn(async () => ({ ok: true as const, sha: 'new-commit', url: 'https://gh/c' })),
  }
}

function request(
  path: string,
  init: RequestInit & { sessionId?: string } = {},
): Request {
  const headers = new Headers(init.headers)
  if (init.sessionId) headers.set('cookie', `${SESSION_COOKIE}=${init.sessionId}`)
  return new Request(`${ORIGIN}/api/copy-ink${path}`, { ...init, headers })
}

beforeEach(async () => {
  runtime = createTestRuntime({ path: '/' })
  backend = makeBackend()
  auth = {
    id: 'fake',
    authorizeUrl: ({ state }) => `https://forge.test/authorize?state=${state}`,
    exchange: vi.fn(async () => ({ token: 'tok', user: testUser })),
    getUser: vi.fn(async () => testUser),
  }
  setServices({ backend, auth })
  handler = createCopyInkHandler()

  // Created up front so the many `sessionId: signedIn()` call sites stay
  // expressions rather than each becoming an await.
  sessionId = (await runtime.sessions.create(testUser, 'tok')).id
})

afterEach(() => {
  resetServices()
  resetRuntime()
  vi.restoreAllMocks()
})

const signedIn = (): string => sessionId

describe('safeReturnPath', () => {
  it.each([
    [null, '/'],
    ['/about', '/about'],
    ['https://evil.test', '/'],
    ['//evil.test', '/'],
    ['javascript:alert(1)', '/'],
    // Browsers normalise a backslash to a slash, so this is `//evil.test`.
    ['/\\evil.test', '/'],
    ['/\\\\evil.test', '/'],
    ['/about\nX-Injected: 1', '/'],
    ['/about?next=/x#y', '/about?next=/x#y'],
  ])('%o -> %o', (input, expected) => {
    expect(safeReturnPath(input)).toBe(expected)
  })
})

describe('routing', () => {
  it('404s an unknown route', async () => {
    const response = await handler.GET(request('/nope'))
    expect(response.status).toBe(404)
  })
})

describe('authorisation', () => {
  it('reports no session when the cookie is absent', async () => {
    const response = await handler.GET(request('/session'))
    expect(await response.json()).toEqual({ session: null })
  })

  it('never returns the forge token to the browser', async () => {
    const response = await handler.GET(request('/session', { sessionId: signedIn() }))
    expect(await response.text()).not.toContain('tok')
  })

  it.each(['/content?scope=&locale=en', '/collections?collection=posts&locale=en', '/sitemap?locale=en'])(
    '401s %s without a session',
    async (path) => {
      const response = await handler.GET(request(path))
      expect(response.status).toBe(401)
      expect((await response.json()).code).toBe('NOT_AUTHENTICATED')
    },
  )

  it('403s a signed-in user who is not on the allowlist', async () => {
    const id = (await runtime.sessions.create({ ...testUser, login: 'mallory', email: 'm@evil.test' }, 'tok')).id
    const response = await handler.GET(request('/content?scope=&locale=en', { sessionId: id }))

    expect(response.status).toBe(403)
    expect((await response.json()).code).toBe('NOT_AUTHORISED')
  })

  it('401s a publish without a session, before touching the backend', async () => {
    const response = await handler.POST(
      request('/publish', { method: 'POST', body: JSON.stringify({ changes: [], baseSha: null }) }),
    )

    expect(response.status).toBe(401)
    expect(backend.commit).not.toHaveBeenCalled()
  })
})

describe('content endpoints', () => {
  it('returns a scope’s parsed data', async () => {
    const response = await handler.GET(request('/content?scope=about&locale=en', { sessionId: signedIn() }))
    const body = await response.json()

    expect(body.exists).toBe(true)
    expect(body.data.heroTitle).toBe('About us')
  })

  it('reports a scope with no file rather than erroring', async () => {
    const response = await handler.GET(request('/content?scope=ghost&locale=en', { sessionId: signedIn() }))
    expect(await response.json()).toMatchObject({ exists: false, data: {} })
  })

  it('reads a collection item by its scope path', async () => {
    const response = await handler.GET(
      request('/content?scope=_collections%2Fposts%2Fhello-world&locale=en', { sessionId: signedIn() }),
    )

    expect((await response.json()).data.title).toBe('Hello world')
  })

  it('rejects an undeclared locale', async () => {
    const response = await handler.GET(request('/content?scope=&locale=fr', { sessionId: signedIn() }))
    expect(response.status).toBe(400)
    expect((await response.json()).code).toBe('UNKNOWN_LOCALE')
  })

  it('lists collection items including drafts, for the editor', async () => {
    const response = await handler.GET(
      request('/collections?collection=posts&locale=en', { sessionId: signedIn() }),
    )
    const body = await response.json()

    expect(body.collection).toMatchObject({ name: 'posts', slugFrom: 'title' })
    expect(body.items.map((item: { slug: string }) => item.slug)).toContain('hidden')
  })

  it('rejects an unknown collection', async () => {
    const response = await handler.GET(
      request('/collections?collection=ghosts&locale=en', { sessionId: signedIn() }),
    )
    expect((await response.json()).code).toBe('UNKNOWN_COLLECTION')
  })

  it('lists page scopes for the site map', async () => {
    const response = await handler.GET(request('/sitemap?locale=en', { sessionId: signedIn() }))
    const scopes = (await response.json()).scopes.map((entry: { scope: string }) => entry.scope)

    expect(scopes).toContain('about')
    expect(scopes).toContain('contact')
  })
})

describe('publishing', () => {
  const publish = (body: unknown, sessionId?: string) =>
    handler.POST(
      request('/publish', {
        method: 'POST',
        body: JSON.stringify(body),
        ...(sessionId ? { sessionId } : {}),
      }),
    )

  it('refuses a change that would write outside the content tree', async () => {
    const attempts = [
      { kind: 'field', scope: 'about', locale: '../../..', field: 'x', before: null, after: 'p' },
      {
        kind: 'image',
        scope: 'about',
        locale: 'en',
        field: 'aboutImg',
        before: null,
        path: '../../../.github/workflows/evil.yml',
        filename: 'e.png',
        width: 1,
        height: 1,
        alt: '',
        data: 'ZXZpbA==',
      },
      { kind: 'item-create', collection: 'posts', locale: 'en', slug: '../../next.config', values: {} },
    ]

    for (const change of attempts) {
      const response = await publish({ baseSha: 'head-sha', changes: [change] }, signedIn())

      expect(response.status).toBe(400)
      expect(backend.commit).not.toHaveBeenCalled()
    }
  })

  it('commits the changeset and returns the commit', async () => {
    const response = await publish(
      {
        baseSha: 'head-sha',
        changes: [
          { kind: 'field', scope: 'about', locale: 'en', field: 'heroTitle', before: 'About us', after: 'New' },
        ],
      },
      signedIn(),
    )

    expect(await response.json()).toMatchObject({ ok: true, commitSha: 'new-commit' })

    const [files, baseSha, message, author] = backend.commit.mock.calls[0]!
    expect(files).toHaveLength(1)
    expect(baseSha).toBe('head-sha')
    expect(message).toContain('content: update about')
    expect(message).toContain('Co-authored-by: Jane Client <jane@example.com>')
    expect(author).toEqual({ name: 'Jane Client', email: 'jane@example.com' })
  })

  it('rejects an empty changeset', async () => {
    const response = await publish({ baseSha: null, changes: [] }, signedIn())
    expect(response.status).toBe(400)
    expect(backend.commit).not.toHaveBeenCalled()
  })

  it('surfaces a stale base as 409 so the editor can say to reload', async () => {
    backend.commit.mockResolvedValueOnce({
      ok: false,
      code: 'STALE_BASE',
      error: 'The branch has moved since this session started.',
    })

    const response = await publish(
      {
        baseSha: 'old',
        changes: [{ kind: 'field', scope: 'about', locale: 'en', field: 'heroTitle', before: null, after: 'x' }],
      },
      signedIn(),
    )

    expect(response.status).toBe(409)
    expect((await response.json()).code).toBe('STALE_BASE')
  })

  it('reports a backend failure as 502', async () => {
    backend.commit.mockResolvedValueOnce({ ok: false, code: 'BACKEND_ERROR', error: 'boom' })

    const response = await publish(
      {
        baseSha: null,
        changes: [{ kind: 'field', scope: 'about', locale: 'en', field: 'heroTitle', before: null, after: 'x' }],
      },
      signedIn(),
    )

    expect(response.status).toBe(502)
  })
})

describe('sign-in flow', () => {
  it('redirects to the provider and remembers state and return path', async () => {
    const response = await handler.GET(request('/auth/signin?next=%2Fabout'))

    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toContain('https://forge.test/authorize?state=')

    const cookies = response.headers.getSetCookie().join('; ')
    expect(cookies).toContain('copy-ink-oauth-state=')
    expect(cookies).toContain('copy-ink-return-to=%2Fabout')
    expect(cookies).toContain('HttpOnly')
  })

  it('refuses an off-site return path', async () => {
    const response = await handler.GET(request('/auth/signin?next=https%3A%2F%2Fevil.test'))
    expect(response.headers.getSetCookie().join('; ')).toContain('copy-ink-return-to=%2F;')
  })

  it('rejects a callback with no state', async () => {
    const response = await handler.GET(request('/auth/callback?code=abc'))
    expect(response.status).toBe(401)
  })

  it('rejects a callback whose state does not match the cookie', async () => {
    const response = await handler.GET(
      request('/auth/callback?code=abc&state=forged', {
        headers: { cookie: 'copy-ink-oauth-state=real' },
      }),
    )

    expect(response.status).toBe(401)
    expect((await response.json()).error).toMatch(/could not be verified/i)
  })

  it('rejects a callback with no code', async () => {
    const response = await handler.GET(
      request('/auth/callback?state=s', { headers: { cookie: 'copy-ink-oauth-state=s' } }),
    )
    expect(response.status).toBe(401)
  })

  it('creates a session and redirects on success', async () => {
    const response = await handler.GET(
      request('/auth/callback?code=abc&state=s', {
        headers: { cookie: 'copy-ink-oauth-state=s; copy-ink-return-to=/about' },
      }),
    )

    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('/about')

    const cookies = response.headers.getSetCookie().join('; ')
    expect(cookies).toContain(`${SESSION_COOKIE}=`)
    expect(cookies).toContain('HttpOnly')

    // The cookie has to name a session that actually resolves, which counting
    // the store would not prove.
    const issued = decodeURIComponent([...cookies.matchAll(/copy-ink-session=([^;]+)/g)][0]![1]!)
    expect(await runtime.sessions.get(issued)).toMatchObject({ user: testUser })
  })

  it('refuses a user who is not on the allowlist', async () => {
    ;(auth.exchange as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      token: 'tok',
      user: { ...testUser, login: 'mallory', email: 'm@evil.test' },
    })

    const response = await handler.GET(
      request('/auth/callback?code=abc&state=s', { headers: { cookie: 'copy-ink-oauth-state=s' } }),
    )

    expect(response.status).toBe(403)
    expect(response.headers.getSetCookie().join('; ')).not.toContain(`${SESSION_COOKIE}=`)
  })

  it('sends a browser back to the sign-in screen instead of showing it JSON', async () => {
    const visit = async (path: string, cookie = '') =>
      (await handler.GET(request(path, { headers: { accept: 'text/html,*/*', cookie } }))).headers.get('location')
    const returning = 'copy-ink-oauth-state=s; copy-ink-return-to=/about'

    expect(await visit('/auth/callback?error=access_denied&state=s', returning)).toBe('/admin?error=cancelled&next=%2Fabout')
    expect(await visit('/auth/callback?code=c&state=forged', returning)).toBe('/admin?error=expired&next=%2Fabout')
    expect(await visit('/auth/callback?code=c&state=x', 'copy-ink-return-to=//evil.test')).toBe('/admin?error=expired&next=%2F')

    ;(auth.exchange as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ token: 't', user: { ...testUser, login: 'mallory', email: 'm@evil.test' } })
    expect(await visit('/auth/callback?code=c&state=s', returning)).toBe('/admin?error=not-allowed&next=%2Fabout')
  })

  it('destroys the session and clears the cookie on sign-out', async () => {
    const id = signedIn()
    const response = await handler.POST(request('/auth/signout', { method: 'POST', sessionId: id }))

    expect(await response.json()).toEqual({ ok: true })
    expect(await runtime.sessions.get(id)).toBeNull()
    expect(response.headers.getSetCookie().join('; ')).toContain('Max-Age=0')
  })
})

describe('signed-cookie sessions', () => {
  const SECRET = 'x'.repeat(32)

  /** Stands in for a second serverless instance: same secret, no shared memory. */
  function instance() {
    const store = new SignedSessionStore({ secret: SECRET })
    const created = createTestRuntime({ path: '/', sessions: store })
    setServices({ backend, auth })
    return { runtime: created, handler: createCopyInkHandler() }
  }

  it('carries a sign-in from one instance to the next', async () => {
    const first = instance()

    const callback = await first.handler.GET(
      request('/auth/callback?code=abc&state=s', {
        headers: { cookie: 'copy-ink-oauth-state=s; copy-ink-return-to=/about' },
      }),
    )

    const cookie = callback.headers.getSetCookie().join('; ')
    const id = decodeURIComponent([...cookie.matchAll(/copy-ink-session=([^;]+)/g)][0]![1]!)

    // A different process entirely — with the memory store this 401s, which is
    // exactly what a client hits mid-edit on serverless.
    const second = instance()
    const response = await second.handler.GET(
      request('/content?scope=about&locale=en', { sessionId: id }),
    )

    expect(response.status).toBe(200)
    expect((await response.json()).data.heroTitle).toBe('About us')
  })

  it('refuses a cookie signed with a different secret', async () => {
    const other = new SignedSessionStore({ secret: 'y'.repeat(32) })
    const forged = (await other.create(testUser, '')).id

    const response = await instance().handler.GET(
      request('/content?scope=about&locale=en', { sessionId: forged }),
    )

    expect(response.status).toBe(401)
  })
})

describe('local development auth', () => {
  it('signs in without a forge and skips the allowlist entirely', async () => {
    const { LocalAuthProvider } = await import('../../src/auth/local.js')
    setServices({ backend, auth: new LocalAuthProvider() })

    const signin = await handler.GET(request('/auth/signin'))
    const target = new URL(signin.headers.get('location')!)
    const state = target.searchParams.get('state')!

    const callback = await handler.GET(
      request(`/auth/callback?code=local&state=${state}`, {
        headers: { cookie: `copy-ink-oauth-state=${state}` },
      }),
    )

    // `local-dev` is on no allowlist, and must not need to be.
    expect(callback.status).toBe(302)

    const id = [...callback.headers.getSetCookie().join('; ').matchAll(/copy-ink-session=([^;]+)/g)][0]![1]!
    const content = await handler.GET(request('/content?scope=&locale=en', { sessionId: id }))
    expect(content.status).toBe(200)
  })
})
