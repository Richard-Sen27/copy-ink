export interface CopyInkUser {
  readonly login: string
  readonly name: string | null
  readonly email: string | null
  readonly avatarUrl: string | null
}

export interface EditorSession {
  readonly id: string
  readonly user: CopyInkUser
  /**
   * Forge access token. It stays in this process and is never serialised to
   * the browser — the cookie carries only the session id.
   */
  readonly token: string
  readonly createdAt: number
  readonly expiresAt: number
}

/** The subset of a session that is safe to send to the browser. */
export interface PublicSession {
  readonly user: CopyInkUser
  readonly expiresAt: number
}

export const SESSION_COOKIE = 'copy-ink-session'

const DEFAULT_TTL_MS = 12 * 60 * 60 * 1000

export interface SessionStore {
  create(user: CopyInkUser, token: string): EditorSession
  get(id: string): EditorSession | null
  destroy(id: string): void
  size(): number
}

/**
 * Sessions live in this process's memory by design: the forge token must not
 * reach the browser or disk. A host that runs several instances, or serverless
 * functions that cold-start often, should supply its own store via
 * `setupCopyInk({ sessions })` — otherwise a client is signed out whenever the
 * instance holding their session goes away.
 */
export class MemorySessionStore implements SessionStore {
  private readonly sessions = new Map<string, EditorSession>()
  private readonly ttlMs: number
  private readonly now: () => number

  constructor(options: { ttlMs?: number; now?: () => number } = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
    this.now = options.now ?? Date.now
  }

  create(user: CopyInkUser, token: string): EditorSession {
    this.sweep()

    const createdAt = this.now()
    const session: EditorSession = {
      id: globalThis.crypto.randomUUID(),
      user,
      token,
      createdAt,
      expiresAt: createdAt + this.ttlMs,
    }

    this.sessions.set(session.id, session)
    return session
  }

  get(id: string): EditorSession | null {
    const session = this.sessions.get(id)
    if (!session) return null

    if (session.expiresAt <= this.now()) {
      this.sessions.delete(id)
      return null
    }

    return session
  }

  destroy(id: string): void {
    this.sessions.delete(id)
  }

  size(): number {
    return this.sessions.size
  }

  private sweep(): void {
    const now = this.now()
    for (const [id, session] of this.sessions) {
      if (session.expiresAt <= now) this.sessions.delete(id)
    }
  }
}

export function toPublicSession(session: EditorSession): PublicSession {
  return { user: session.user, expiresAt: session.expiresAt }
}
