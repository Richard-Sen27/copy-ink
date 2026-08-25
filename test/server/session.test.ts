import { describe, expect, it } from 'vitest'
import { MemorySessionStore, toPublicSession } from '../../src/server/session.js'

const user = { login: 'jane', name: 'Jane', email: 'jane@example.com', avatarUrl: null }

describe('MemorySessionStore', () => {
  it('creates a retrievable session with a unique id', () => {
    const store = new MemorySessionStore({ isolate: true })
    const a = store.create(user, 'token-a')
    const b = store.create(user, 'token-b')

    expect(a.id).not.toBe(b.id)
    expect(store.get(a.id)?.token).toBe('token-a')
  })

  it('returns null for an unknown id', () => {
    expect(new MemorySessionStore({ isolate: true }).get('nope')).toBeNull()
  })

  it('expires sessions', () => {
    let now = 1000
    const store = new MemorySessionStore({ isolate: true, ttlMs: 500, now: () => now })
    const session = store.create(user, 'token')

    expect(store.get(session.id)).not.toBeNull()
    now = 1600
    expect(store.get(session.id)).toBeNull()
  })

  it('sweeps expired sessions when a new one is created', () => {
    let now = 0
    const store = new MemorySessionStore({ isolate: true, ttlMs: 100, now: () => now })
    store.create(user, 'a')
    expect(store.size()).toBe(1)

    now = 500
    store.create(user, 'b')
    expect(store.size()).toBe(1)
  })

  it('destroys a session on sign-out', () => {
    const store = new MemorySessionStore({ isolate: true })
    const session = store.create(user, 'token')

    store.destroy(session.id)
    expect(store.get(session.id)).toBeNull()
  })
})

describe('toPublicSession', () => {
  it('never exposes the forge token to the browser', () => {
    const store = new MemorySessionStore({ isolate: true })
    const session = store.create(user, 'super-secret')
    const publicShape = toPublicSession(session)

    expect(publicShape).toEqual({ user, expiresAt: session.expiresAt })
    expect(JSON.stringify(publicShape)).not.toContain('super-secret')
  })
})

describe('store sharing', () => {
  it('shares one store across module instances by default', () => {
    // Next compiles Server Components and Route Handlers into separate module
    // graphs; a per-module Map would hide the handler's session from the page.
    const a = new MemorySessionStore()
    const b = new MemorySessionStore()
    const session = a.create(user, 'token')

    expect(b.get(session.id)?.token).toBe('token')
    b.destroy(session.id)
  })

  it('isolates when asked, so tests do not leak into each other', () => {
    const a = new MemorySessionStore({ isolate: true })
    const b = new MemorySessionStore({ isolate: true })

    expect(b.get(a.create(user, 'token').id)).toBeNull()
  })
})
