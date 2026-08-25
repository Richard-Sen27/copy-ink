import { describe, expect, it, vi } from 'vitest'
import { GitHubAuthProvider, gitHubAuthFromEnv } from '../../src/auth/github.js'
import { isAllowed } from '../../src/auth/types.js'
import { CopyInkError } from '../../src/core/errors.js'

const user = { login: 'jane', name: 'Jane Client', email: 'jane@example.com', avatarUrl: null }

function respond(handlers: Array<{ match: string; status?: number; body: unknown }>) {
  return vi.fn(async (input: string | URL) => {
    const url = String(input)
    const handler = handlers.find((entry) => url.includes(entry.match))
    if (!handler) return new Response('{}', { status: 404 })

    return new Response(JSON.stringify(handler.body), {
      status: handler.status ?? 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as unknown as typeof fetch
}

describe('isAllowed', () => {
  it('matches login or email, case-insensitively', () => {
    expect(isAllowed(user, ['jane'])).toBe(true)
    expect(isAllowed(user, ['JANE@example.com'])).toBe(true)
    expect(isAllowed(user, [' jane@example.com '])).toBe(true)
    expect(isAllowed(user, ['someone-else'])).toBe(false)
    expect(isAllowed(user, [])).toBe(false)
  })

  it('ignores a null email rather than matching everything', () => {
    expect(isAllowed({ ...user, email: null }, ['jane@example.com'])).toBe(false)
  })
})

describe('GitHubAuthProvider', () => {
  const provider = new GitHubAuthProvider({ clientId: 'cid', clientSecret: 'secret' })

  it('builds an authorize URL with state and a narrow scope', () => {
    const url = new URL(
      provider.authorizeUrl({ redirectUri: 'https://site.test/api/copy-ink/auth/callback', state: 's1' }),
    )

    expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize')
    expect(url.searchParams.get('client_id')).toBe('cid')
    expect(url.searchParams.get('state')).toBe('s1')
    expect(url.searchParams.get('scope')).toBe('read:user user:email')
    expect(url.searchParams.get('scope')).not.toContain('repo')
  })

  it('exchanges a code for a token and identity', async () => {
    const auth = new GitHubAuthProvider({
      clientId: 'cid',
      clientSecret: 'secret',
      fetchImpl: respond([
        { match: 'access_token', body: { access_token: 'gho_x' } },
        { match: '/user', body: { login: 'jane', name: 'Jane Client', email: 'jane@example.com', avatar_url: null } },
      ]),
    })

    await expect(auth.exchange({ code: 'c', redirectUri: 'https://site.test/cb' })).resolves.toEqual({
      token: 'gho_x',
      user,
    })
  })

  it('falls back to the verified primary email for a private profile', async () => {
    const auth = new GitHubAuthProvider({
      clientId: 'cid',
      clientSecret: 'secret',
      fetchImpl: respond([
        { match: '/user/emails', body: [{ email: 'jane@example.com', primary: true, verified: true }] },
        { match: '/user', body: { login: 'jane', name: 'Jane Client', email: null, avatar_url: null } },
      ]),
    })

    expect((await auth.getUser('token'))?.email).toBe('jane@example.com')
  })

  it('reports a rejected exchange', async () => {
    const auth = new GitHubAuthProvider({
      clientId: 'cid',
      clientSecret: 'secret',
      fetchImpl: respond([
        { match: 'access_token', body: { error_description: 'The code has expired.' } },
      ]),
    })

    await expect(auth.exchange({ code: 'c', redirectUri: 'x' })).rejects.toThrow(CopyInkError)
    await expect(auth.exchange({ code: 'c', redirectUri: 'x' })).rejects.toThrow(/has expired/)
  })

  it('returns null for a token GitHub no longer accepts', async () => {
    const auth = new GitHubAuthProvider({
      clientId: 'cid',
      clientSecret: 'secret',
      fetchImpl: respond([{ match: '/user', status: 401, body: {} }]),
    })

    expect(await auth.getUser('stale')).toBeNull()
  })
})

describe('gitHubAuthFromEnv', () => {
  it('builds a provider when both credentials are present', () => {
    expect(
      gitHubAuthFromEnv({ COPY_INK_GITHUB_CLIENT_ID: 'a', COPY_INK_GITHUB_CLIENT_SECRET: 'b' }),
    ).toBeInstanceOf(GitHubAuthProvider)
  })

  it('returns null when either is missing', () => {
    expect(gitHubAuthFromEnv({ COPY_INK_GITHUB_CLIENT_ID: 'a' })).toBeNull()
    expect(gitHubAuthFromEnv({})).toBeNull()
  })
})
