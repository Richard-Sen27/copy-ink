import { describe, expect, it } from 'vitest'
import { LOCAL_AUTH_ID, LocalAuthProvider } from '../../src/auth/local.js'

describe('LocalAuthProvider', () => {
  const provider = new LocalAuthProvider()

  it('bounces straight back to the callback, keeping the state check intact', () => {
    const url = new URL(
      provider.authorizeUrl({
        redirectUri: 'http://localhost:3000/api/copy-ink/auth/callback',
        state: 's1',
      }),
    )

    expect(url.origin + url.pathname).toBe('http://localhost:3000/api/copy-ink/auth/callback')
    expect(url.searchParams.get('state')).toBe('s1')
    expect(url.searchParams.get('code')).toBe(LOCAL_AUTH_ID)
  })

  it('signs in a developer with no forge round trip', async () => {
    const { token, user } = await provider.exchange()

    expect(token).toBe(LOCAL_AUTH_ID)
    expect(user.login).toBe('local-dev')
  })

  it('accepts a custom identity', async () => {
    const custom = new LocalAuthProvider({
      login: 'richard',
      name: 'Richard',
      email: 'r@localhost',
      avatarUrl: null,
    })

    expect((await custom.getUser()).login).toBe('richard')
  })
})
