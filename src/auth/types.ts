import type { CopyInkUser } from '../server/session.js'

/**
 * Who the user is and whether they may edit — deliberately separate from
 * `ContentBackend`, which answers how files get written. Splitting them is what
 * allows any sign-in method to pair with a GitHub App committing on the
 * client's behalf.
 */
export interface AuthProvider {
  readonly id: string
  /** Where to send the browser to begin sign-in. */
  authorizeUrl(input: { redirectUri: string; state: string }): string
  /** Exchanges the callback code for a token and the user's identity. */
  exchange(input: { code: string; redirectUri: string }): Promise<{
    token: string
    user: CopyInkUser
  }>
  /** Resolves a token back to a user, or null once it stops working. */
  getUser(token: string): Promise<CopyInkUser | null>
}

/**
 * Allowlist matching is case-insensitive and accepts either the forge login or
 * the account's email address, so a dev can write whichever they know.
 */
export function isAllowed(user: CopyInkUser, allowlist: readonly string[]): boolean {
  const candidates = [user.login, user.email]
    .filter((value): value is string => typeof value === 'string' && value !== '')
    .map((value) => value.toLowerCase())

  return allowlist.some((entry) => candidates.includes(entry.trim().toLowerCase()))
}
