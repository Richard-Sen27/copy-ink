import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthProvider } from '../../src/auth/types.js'
import { Copy } from '../../src/index.js'
import { resolveConfig } from '../../src/config/resolve.js'
import { nodeFs } from '../../src/core/node-fs.js'
import { AdminPage } from '../../src/server/admin.js'
import { createCopyInkHandler } from '../../src/server/handler.js'
import { resetRuntime, setupCopyInk } from '../../src/server/runtime.js'
import { resetServices, setServices } from '../../src/server/services.js'
import { MemorySessionStore, SESSION_COOKIE } from '../../src/server/session.js'
import { baseConfig, createTestRuntime, render, testUser } from '../helpers/runtime.js'

let cookieValue = ''
vi.mock('next/headers', () => ({
  draftMode: async () => ({ isEnabled: true, enable() {}, disable() {} }),
  cookies: async () => ({ get: () => ({ value: cookieValue }) }),
  headers: async () => new Headers(),
}))

const auth: AuthProvider = {
  id: 'fake',
  authorizeUrl: ({ redirectUri }) => `https://forge.test/?r=${encodeURIComponent(redirectUri)}`,
  exchange: async () => ({
    token: 't',
    user: { ...testUser, login: 'x', email: 'public@other.com', emails: ['jane@example.com', 'spare@x.com'] },
  }),
  getUser: async () => null,
}

beforeEach(() => setServices({ auth }))
afterEach(() => {
  resetServices()
  resetRuntime()
  vi.unstubAllEnvs()
})

describe('sign-in address', () => {
  const redirectFor = async (config = baseConfig) => {
    createTestRuntime({ config })
    const response = await createCopyInkHandler().GET(
      new Request('https://localhost:3000/api/copy-ink/auth/signin/'),
    )
    return response.status === 302
      ? new URL(response.headers.get('location')!).searchParams.get('r')
      : response.status
  }

  it('uses the configured site, then the environment, then the request', async () => {
    expect(await redirectFor()).toBe('https://localhost:3000/api/copy-ink/auth/callback')

    vi.stubEnv('COPY_INK_SITE_URL', 'https://env.example/')
    expect(await redirectFor()).toBe('https://env.example/api/copy-ink/auth/callback')
    expect(await redirectFor({ ...baseConfig, siteUrl: 'https://conf.example' })).toBe(
      'https://conf.example/api/copy-ink/auth/callback',
    )

    vi.stubEnv('COPY_INK_SITE_URL', 'env.example')
    expect(await redirectFor()).toBe(400)
  })
})

describe('the allowlist', () => {
  it('matches any verified address and keeps only the one that matched', async () => {
    const runtime = createTestRuntime()
    const response = await createCopyInkHandler().GET(
      new Request('https://s.test/api/copy-ink/auth/callback?code=c&state=s', {
        headers: { cookie: 'copy-ink-oauth-state=s' },
      }),
    )
    expect(response.status).toBe(302)

    const id = /copy-ink-session=([^;]+)/.exec(response.headers.getSetCookie().join(';'))![1]!
    expect((await runtime.sessions.get(id))?.user).toMatchObject({
      email: 'public@other.com',
      emails: ['jane@example.com'],
    })
  })

  it('ends a session the moment its owner is taken off', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const sessions = new MemorySessionStore({ isolate: true })
    cookieValue = (await sessions.create(testUser, 't')).id

    const setup = (allowlist: string[]) =>
      setupCopyInk({ ...baseConfig, auth: { provider: 'github', allowlist } }, { root: '/none', fs: nodeFs, sessions })
    const session = async () => {
      const response = await createCopyInkHandler().GET(
        new Request('https://s.test/api/copy-ink/session', {
          headers: { cookie: `${SESSION_COOKIE}=${cookieValue}` },
        }),
      )
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      return (await response.json()).session
    }

    expect(await setup(['jane']).editorSession()).not.toBeNull()
    expect(await session()).not.toBeNull()

    expect(await setup(['someone-else']).editorSession()).toBeNull()
    expect(await session()).toBeNull()
  })
})

describe('AdminPage', () => {
  it('never links off the site', async () => {
    createTestRuntime({ editing: true })
    const html = await render(await AdminPage({ searchParams: Promise.resolve({ next: 'https://evil.com' }) }))
    expect(html).toContain('href="/"')
    expect(html).not.toContain('evil.com')
  })

  it('offers the way in that fits, and comes back to the studio', async () => {
    createTestRuntime()
    expect(await render(await AdminPage({}))).toContain('Sign in with GitHub')
    expect(await render(await AdminPage({}))).toContain('signin?next=%2Fadmin')

    setServices({ auth: { ...auth, id: 'local' } })
    const local = await render(await AdminPage({}))
    expect(local).toContain('Start editing')
    expect(local).not.toContain('GitHub')
  })

  it('says why sign-in failed, and nothing an address makes up', async () => {
    createTestRuntime()
    const screenFor = async (error: string) => render(await AdminPage({ searchParams: Promise.resolve({ error }) }))
    expect(await screenFor('not-allowed')).toContain('This account cannot edit this site')
    expect(await screenFor('constructor')).not.toContain('role="alert"')
    expect(await screenFor('Call 555')).not.toContain('555')
  })
})

describe('a page field locked in the config', () => {
  it('is marked as locked on the page, as the server will treat it', async () => {
    createTestRuntime({
      editing: true,
      config: { ...baseConfig, pages: { '': { fields: { heroTitle: { type: 'text', editable: false } } } } },
    })
    expect(await render(createElement(Copy, { field: 'heroTitle' }))).toContain('data-copy-locked="true"')
  })
})

describe('config', () => {
  const codes = (config: object) => {
    try {
      resolveConfig({ ...baseConfig, ...config })
      return []
    } catch (cause) {
      return (cause as { details: { issues: Array<{ code: string }> } }).details.issues.map((entry) => entry.code)
    }
  }

  it('resolves pages by normalised path', () => {
    const { config } = resolveConfig({ ...baseConfig, pages: { '/about/': { label: 'About us' } } })
    expect(config.pages).toEqual({ about: { label: 'About us', fields: {} } })
  })

  it.each([
    ['page-scope', { pages: { '_collections/x': {} } }],
    ['page-field', { pages: { about: { fields: { _locked: { type: 'text' } } } } }],
    ['list-no-items', { pages: { about: { fields: { a: { type: 'list' } } } } }],
    ['list-nested', { pages: { about: { fields: { a: { type: 'list', of: { type: 'list', of: { type: 'text' } } } } } } }],
    ['list-range', { pages: { about: { fields: { a: { type: 'list', of: { type: 'text' }, min: 2, max: 1 } } } } }],
    ['list-locked-entry', { pages: { about: { fields: { a: { type: 'list', of: { fields: { b: { type: 'text', editable: false } } } } } } } }],
    ['select-no-options', { pages: { about: { fields: { a: { type: 'list', of: { type: 'select', options: [] } } } } } }],
    ['site-url', { siteUrl: 'example.com' }],
  ])('reports %s', (code, config) => {
    expect(codes(config)).toEqual([code])
  })
})
