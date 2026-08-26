import { describe, expect, it } from 'vitest'
import { MemorySessionStore, toPublicSession } from '../../src/server/session.js'
import {
  SESSION_SECRET_ENV,
  SignedSessionStore,
  sessionStoreFromEnv,
} from '../../src/server/signed-sessions.js'

const user = { login: 'jane', name: 'Jane', email: 'jane@example.com', avatarUrl: null }
const SECRET = 'a'.repeat(32)

describe('MemorySessionStore', () => {
  it('creates a retrievable session with a unique id', async () => {
    const store = new MemorySessionStore({ isolate: true })
    const a = await store.create(user, 'token-a')
    const b = await store.create(user, 'token-b')

    expect(a.id).not.toBe(b.id)
    expect((await store.get(a.id))?.token).toBe('token-a')
  })

  it('returns null for an unknown id', async () => {
    expect(await new MemorySessionStore({ isolate: true }).get('nope')).toBeNull()
  })

  it('expires sessions', async () => {
    let now = 1000
    const store = new MemorySessionStore({ isolate: true, ttlMs: 500, now: () => now })
    const session = await store.create(user, 'token')

    expect(await store.get(session.id)).not.toBeNull()
    now = 1600
    expect(await store.get(session.id)).toBeNull()
  })

  it('sweeps expired sessions when a new one is created', async () => {
    let now = 0
    const store = new MemorySessionStore({ isolate: true, ttlMs: 100, now: () => now })
    await store.create(user, 'a')
    expect(await store.size()).toBe(1)

    now = 500
    await store.create(user, 'b')
    expect(await store.size()).toBe(1)
  })

  it('destroys a session on sign-out', async () => {
    const store = new MemorySessionStore({ isolate: true })
    const session = await store.create(user, 'token')

    await store.destroy(session.id)
    expect(await store.get(session.id)).toBeNull()
  })
})

describe('toPublicSession', () => {
  it('never exposes the forge token to the browser', async () => {
    const store = new MemorySessionStore({ isolate: true })
    const session = await store.create(user, 'super-secret')
    const publicShape = toPublicSession(session)

    expect(publicShape).toEqual({ user, expiresAt: session.expiresAt })
    expect(JSON.stringify(publicShape)).not.toContain('super-secret')
  })
})

describe('store sharing', () => {
  it('shares one store across module instances by default', async () => {
    // Next compiles Server Components and Route Handlers into separate module
    // graphs; a per-module Map would hide the handler's session from the page.
    const a = new MemorySessionStore()
    const b = new MemorySessionStore()
    const session = await a.create(user, 'token')

    expect((await b.get(session.id))?.token).toBe('token')
    await b.destroy(session.id)
  })

  it('isolates when asked, so tests do not leak into each other', async () => {
    const a = new MemorySessionStore({ isolate: true })
    const b = new MemorySessionStore({ isolate: true })

    expect(await b.get((await a.create(user, 'token')).id)).toBeNull()
  })
})

describe('SignedSessionStore', () => {
  const store = new SignedSessionStore({ secret: SECRET })

  it('round-trips a session through a value it hands to the browser', async () => {
    const created = await store.create(user, 'ignored')
    const read = await store.get(created.id)

    expect(read?.user).toEqual(user)
    expect(read?.expiresAt).toBe(created.expiresAt)
  })

  it('survives a different instance, which is the entire point', async () => {
    // Two instances with the same secret stand in for two serverless functions.
    const created = await store.create(user, 'ignored')
    const elsewhere = new SignedSessionStore({ secret: SECRET })

    expect((await elsewhere.get(created.id))?.user.login).toBe('jane')
  })

  it('never carries the forge token, in the cookie or back out', async () => {
    const created = await store.create(user, 'super-secret')

    expect(created.token).toBe('')
    expect(created.id).not.toContain('super-secret')
    expect(atob(created.id.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))).not.toContain(
      'super-secret',
    )
  })

  it('refuses a session signed with another secret', async () => {
    const created = await new SignedSessionStore({ secret: 'b'.repeat(32) }).create(user, '')

    expect(await store.get(created.id)).toBeNull()
  })

  it('refuses a tampered payload', async () => {
    const created = await store.create(user, '')
    const [version, payload, signature] = created.id.split('.') as [string, string, string]

    const forged = btoa(JSON.stringify({ u: { ...user, login: 'root' }, c: 0, e: 9e15 }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')

    expect(await store.get(`${version}.${forged}.${signature}`)).toBeNull()
    expect(await store.get(`${version}.${payload}.${forged}`)).toBeNull()
  })

  it('refuses anything that is not a session at all', async () => {
    for (const id of ['', 'nope', 'v1.a', 'v2.a.b', 'v1..', 'v1.!!!.!!!']) {
      expect(await store.get(id)).toBeNull()
    }
  })

  it('expires a session by the time it carries', async () => {
    let now = 1000
    const clock = new SignedSessionStore({ secret: SECRET, ttlMs: 500, now: () => now })
    const created = await clock.create(user, '')

    expect(await clock.get(created.id)).not.toBeNull()
    now = 1600
    expect(await clock.get(created.id)).toBeNull()
  })

  it('holds nothing, so signing out is the cookie going away', async () => {
    const created = await store.create(user, '')
    await store.destroy(created.id)

    expect(await store.size()).toBe(0)
    expect(await store.get(created.id)).not.toBeNull()
  })

  it('refuses a secret short enough to guess', () => {
    expect(() => new SignedSessionStore({ secret: 'short' })).toThrow(/at least 32 characters/)
  })
})

describe('sessionStoreFromEnv', () => {
  it('builds a signed store only when a secret is set', () => {
    expect(sessionStoreFromEnv({})).toBeNull()
    expect(sessionStoreFromEnv({ [SESSION_SECRET_ENV]: SECRET })).toBeInstanceOf(SignedSessionStore)
  })
})
