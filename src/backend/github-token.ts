import { CopyInkError } from '../core/errors.js'
import { fetchGitHub } from './github-http.js'

const GITHUB_API = 'https://api.github.com'

function base64Url(input: string | Uint8Array): string {
  const binary =
    typeof input === 'string'
      ? input
      : Array.from(input, (byte) => String.fromCharCode(byte)).join('')

  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export interface GitHubAppCredentials {
  readonly appId: string
  /** PEM private key. Newlines may be escaped as `\n`, as env vars usually are. */
  readonly privateKey: string
  readonly installationId: string
}

/** Signs the short-lived JWT that exchanges an App's key for an install token. */
export async function createAppJwt(
  credentials: GitHubAppCredentials,
  now: number = Date.now(),
): Promise<string> {
  const { createSign } = await import('node:crypto')

  const issuedAt = Math.floor(now / 1000) - 60
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = base64Url(
    JSON.stringify({ iat: issuedAt, exp: issuedAt + 9 * 60, iss: credentials.appId }),
  )

  const signer = createSign('RSA-SHA256')
  signer.update(`${header}.${payload}`)
  signer.end()

  const signature = signer
    .sign(credentials.privateKey.replace(/\\n/g, '\n'))
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

  return `${header}.${payload}.${signature}`
}

interface CachedToken {
  readonly token: string
  readonly expiresAt: number
}

/**
 * Mints and caches GitHub App installation tokens.
 *
 * This is what lets the client edit without a GitHub account that has repo
 * write access: copy-ink identifies them via OAuth, then commits with the App's
 * token, scoped to `contents: write` on the one repository.
 */
export class GitHubAppTokenProvider {
  private cached: CachedToken | null = null
  private minting: Promise<string> | null = null

  constructor(
    private readonly credentials: GitHubAppCredentials,
    private readonly fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
    private readonly now: () => number = Date.now,
  ) {}

  async token(): Promise<string> {
    // Refreshed a minute early so a token cannot expire mid-commit.
    if (this.cached && this.cached.expiresAt - 60_000 > this.now()) return this.cached.token

    // A page render and a publish can both find it expired; one mint serves both.
    this.minting ??= this.mint().finally(() => {
      this.minting = null
    })
    return this.minting
  }

  /** Drops a token GitHub has stopped accepting before its stated expiry. */
  invalidate(): void {
    this.cached = null
  }

  private async mint(): Promise<string> {
    const jwt = await createAppJwt(this.credentials, this.now())

    const response = await fetchGitHub(
      this.fetchImpl,
      `${GITHUB_API}/app/installations/${this.credentials.installationId}/access_tokens`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${jwt}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
        },
      },
    )

    if (!response.ok) {
      throw new CopyInkError(
        'BACKEND_ERROR',
        `Could not mint a GitHub App installation token (${response.status}). Check the App id, private key and installation id.`,
        { status: response.status },
      )
    }

    const body = (await response.json()) as { token: string; expires_at: string }
    this.cached = { token: body.token, expiresAt: Date.parse(body.expires_at) }
    return body.token
  }
}

export interface TokenSource {
  token(): Promise<string>
  /** Called when a token was refused; the next `token()` should be a new one. */
  invalidate?(): void
}

/** A shared PAT works as a backend token but can never identify who edited. */
export class StaticTokenProvider implements TokenSource {
  constructor(private readonly value: string) {}

  async token(): Promise<string> {
    return this.value
  }
}

/**
 * Reads credentials from the environment, preferring a GitHub App over a PAT.
 * Returns null when neither is configured.
 */
export function tokenSourceFromEnv(
  env: Record<string, string | undefined> = process.env,
  fetchImpl?: typeof fetch,
): TokenSource | null {
  const appId = env.COPY_INK_GITHUB_APP_ID
  const privateKey = env.COPY_INK_GITHUB_PRIVATE_KEY
  const installationId = env.COPY_INK_GITHUB_INSTALLATION_ID

  if (appId && privateKey && installationId) {
    return new GitHubAppTokenProvider({ appId, privateKey, installationId }, fetchImpl)
  }

  const pat = env.COPY_INK_GITHUB_TOKEN
  return pat ? new StaticTokenProvider(pat) : null
}
