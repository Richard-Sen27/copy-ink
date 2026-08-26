import { CopyInkError } from '../core/errors.js'
import type { CopyInkUser, EditorSession, SessionStore } from './session.js'

export const SESSION_SECRET_ENV = 'COPY_INK_SESSION_SECRET'

/** Short enough to type, long enough that guessing it is not a strategy. */
const MIN_SECRET_LENGTH = 32

const DEFAULT_TTL_MS = 12 * 60 * 60 * 1000
const VERSION = 'v1'

interface Payload {
  readonly u: CopyInkUser
  readonly c: number
  readonly e: number
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/')
    const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return bytes
  } catch {
    return null
  }
}

function isUser(value: unknown): value is CopyInkUser {
  if (typeof value !== 'object' || value === null) return false
  const user = value as Record<string, unknown>
  return typeof user.login === 'string'
}

export interface SignedSessionStoreOptions {
  /** 32+ characters, stable across every instance serving the site. */
  readonly secret: string
  readonly ttlMs?: number
  readonly now?: () => number
}

/**
 * Sessions as a signed cookie, so nothing is held in this process's memory.
 *
 * `MemorySessionStore` exists to keep the forge access token off the browser —
 * but the token is never read after sign-in, because commits are made with the
 * GitHub App installation's own credentials. What a session actually has to
 * carry is identity, and identity is safe to hand back signed.
 *
 * That removes the one thing that made copy-ink awkward on serverless: a client
 * signed in on one instance stays signed in on the next.
 *
 * The trade is explicit — this store sets `token` to `''`. A backend that needs
 * to act as the signed-in user rather than as the App has to keep the token
 * server-side, and needs a stateful store.
 */
export class SignedSessionStore implements SessionStore {
  private readonly secret: string
  private readonly ttlMs: number
  private readonly now: () => number
  private keyPromise: Promise<CryptoKey> | null = null

  constructor(options: SignedSessionStoreOptions) {
    if (options.secret.length < MIN_SECRET_LENGTH) {
      throw new CopyInkError(
        'CONFIG_INVALID',
        `${SESSION_SECRET_ENV} must be at least ${MIN_SECRET_LENGTH} characters. Generate one with: openssl rand -base64 32`,
      )
    }

    this.secret = options.secret
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
    this.now = options.now ?? Date.now
  }

  async create(user: CopyInkUser, _token: string): Promise<EditorSession> {
    const createdAt = this.now()
    const expiresAt = createdAt + this.ttlMs

    const payload = toBase64Url(
      new TextEncoder().encode(JSON.stringify({ u: user, c: createdAt, e: expiresAt })),
    )

    return {
      id: `${VERSION}.${payload}.${await this.sign(payload)}`,
      user,
      // Deliberately dropped: it would otherwise ride to the browser in a cookie.
      token: '',
      createdAt,
      expiresAt,
    }
  }

  async get(id: string): Promise<EditorSession | null> {
    const parts = id.split('.')
    if (parts.length !== 3 || parts[0] !== VERSION) return null

    const [, payload, signature] = parts as [string, string, string]
    if (!(await this.verify(payload, signature))) return null

    const decoded = this.decode(payload)
    if (!decoded || decoded.e <= this.now()) return null

    return { id, user: decoded.u, token: '', createdAt: decoded.c, expiresAt: decoded.e }
  }

  /** Nothing is stored, so signing out is the handler clearing the cookie. */
  async destroy(_id: string): Promise<void> {}

  async size(): Promise<number> {
    return 0
  }

  private decode(payload: string): Payload | null {
    const bytes = fromBase64Url(payload)
    if (!bytes) return null

    try {
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<Payload>

      if (!isUser(parsed.u) || typeof parsed.c !== 'number' || typeof parsed.e !== 'number') {
        return null
      }

      return { u: parsed.u, c: parsed.c, e: parsed.e }
    } catch {
      return null
    }
  }

  private key(): Promise<CryptoKey> {
    this.keyPromise ??= globalThis.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(this.secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify'],
    )

    return this.keyPromise
  }

  private async sign(payload: string): Promise<string> {
    const signature = await globalThis.crypto.subtle.sign(
      'HMAC',
      await this.key(),
      new TextEncoder().encode(payload),
    )

    return toBase64Url(new Uint8Array(signature))
  }

  private async verify(payload: string, signature: string): Promise<boolean> {
    const bytes = fromBase64Url(signature)
    if (!bytes) return false

    // `subtle.verify` compares in constant time, which a string `===` would not.
    return globalThis.crypto.subtle.verify(
      'HMAC',
      await this.key(),
      bytes,
      new TextEncoder().encode(payload),
    )
  }
}

/**
 * The store a host gets by default: signed cookies when a secret is set,
 * per-process memory otherwise.
 */
export function sessionStoreFromEnv(
  env: Record<string, string | undefined> = process.env,
): SignedSessionStore | null {
  const secret = env[SESSION_SECRET_ENV]
  return secret ? new SignedSessionStore({ secret }) : null
}
