import { fetchGitHub } from '../backend/github-http.js'
import { CopyInkError } from '../core/errors.js'
import type { CopyInkUser } from '../server/session.js'
import type { AuthProvider } from './types.js'

export interface GitHubAuthOptions {
  readonly clientId: string
  readonly clientSecret: string
  readonly fetchImpl?: typeof fetch
  readonly authorizeBase?: string
  readonly tokenUrl?: string
  readonly apiBase?: string
}

interface GitHubUserResponse {
  login: string
  name: string | null
  email: string | null
  avatar_url: string | null
}

/**
 * Identifies the client via GitHub OAuth. Note the split: this establishes
 * *who* they are, while commits are made by the App installation token — so
 * the client never needs `repo` scope on their own account.
 *
 * The code-for-token exchange needs the client secret, which cannot live in the
 * browser. A statically exported site has no route handlers and therefore
 * cannot use this provider.
 */
export class GitHubAuthProvider implements AuthProvider {
  readonly id = 'github'

  private readonly clientId: string
  private readonly clientSecret: string
  private readonly fetchImpl: typeof fetch
  private readonly authorizeBase: string
  private readonly tokenUrl: string
  private readonly apiBase: string

  constructor(options: GitHubAuthOptions) {
    this.clientId = options.clientId
    this.clientSecret = options.clientSecret
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis)
    this.authorizeBase = options.authorizeBase ?? 'https://github.com/login/oauth/authorize'
    this.tokenUrl = options.tokenUrl ?? 'https://github.com/login/oauth/access_token'
    this.apiBase = options.apiBase ?? 'https://api.github.com'
  }

  authorizeUrl({ redirectUri, state }: { redirectUri: string; state: string }): string {
    const query = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: redirectUri,
      state,
      scope: 'read:user user:email',
      allow_signup: 'false',
    })

    return `${this.authorizeBase}?${query.toString()}`
  }

  async exchange({
    code,
    redirectUri,
  }: {
    code: string
    redirectUri: string
  }): Promise<{ token: string; user: CopyInkUser }> {
    const response = await fetchGitHub(this.fetchImpl, this.tokenUrl, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    })

    if (!response.ok) {
      throw new CopyInkError('NOT_AUTHENTICATED', `GitHub rejected the sign-in (${response.status}).`)
    }

    const body = (await response.json()) as { access_token?: string; error_description?: string }
    if (!body.access_token) {
      throw new CopyInkError(
        'NOT_AUTHENTICATED',
        body.error_description ?? 'GitHub did not return an access token.',
      )
    }

    const user = await this.getUser(body.access_token)
    if (!user) throw new CopyInkError('NOT_AUTHENTICATED', 'Could not read the GitHub profile.')

    return { token: body.access_token, user }
  }

  async getUser(token: string): Promise<CopyInkUser | null> {
    const response = await fetchGitHub(this.fetchImpl, `${this.apiBase}/user`, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
      },
    })

    if (!response.ok) return null

    const profile = (await response.json()) as GitHubUserResponse

    // Asked for even when the profile shows an address: that one is only the
    // one they made public, not necessarily the one on the allowlist.
    const verified = await this.verifiedEmails(token)
    const email = profile.email ?? verified[0] ?? null
    const others = verified.filter((entry) => entry !== email)

    return {
      login: profile.login,
      name: profile.name,
      email,
      avatarUrl: profile.avatar_url,
      ...(others.length > 0 ? { emails: others } : {}),
    }
  }

  /** The account's verified addresses, the primary one first. */
  private async verifiedEmails(token: string): Promise<string[]> {
    const response = await fetchGitHub(this.fetchImpl, `${this.apiBase}/user/emails`, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
      },
    })

    if (!response.ok) return []

    const emails = (await response.json()) as unknown
    if (!Array.isArray(emails)) return []

    return (emails as Array<{ email: string; primary: boolean; verified: boolean }>)
      .filter((entry) => entry.verified)
      .sort((a, b) => Number(b.primary) - Number(a.primary))
      .map((entry) => entry.email)
  }
}

export function gitHubAuthFromEnv(
  env: Record<string, string | undefined> = process.env,
  fetchImpl?: typeof fetch,
): GitHubAuthProvider | null {
  const clientId = env.COPY_INK_GITHUB_CLIENT_ID
  const clientSecret = env.COPY_INK_GITHUB_CLIENT_SECRET

  if (!clientId || !clientSecret) return null

  return new GitHubAuthProvider({
    clientId,
    clientSecret,
    ...(fetchImpl ? { fetchImpl } : {}),
  })
}
