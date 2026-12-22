import type { ResolvedConfig } from '../config/resolve.js'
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

const normalise = (value: string): string => value.trim().toLowerCase()

/**
 * Allowlist matching is case-insensitive and accepts either the forge login or
 * any of the account's verified email addresses, so a dev can write whichever
 * they know.
 */
export function isAllowed(user: CopyInkUser, allowlist: readonly string[]): boolean {
  const candidates = [user.login, user.email, ...(user.emails ?? [])]
    .filter((value): value is string => typeof value === 'string' && value !== '')
    .map(normalise)

  return allowlist.some((entry) => candidates.includes(normalise(entry)))
}

/** Keeps only the addresses the allowlist asks for, which is all a session needs. */
export function withAllowedEmails(user: CopyInkUser, allowlist: readonly string[]): CopyInkUser {
  const { emails, ...rest } = user
  const wanted = new Set(allowlist.map(normalise))
  const matching = (emails ?? []).filter((email) => wanted.has(normalise(email)))
  return matching.length > 0 ? { ...rest, emails: matching } : rest
}

/**
 * Whether sign-in is the local, credential-free kind. The local backend writes
 * to the working tree, so there is no remote to authenticate against and `next
 * dev` should need no credentials. Never in production, whatever the config says.
 */
export function usesLocalAuth(config: ResolvedConfig): boolean {
  return config.backend.type === 'local' && process.env.NODE_ENV !== 'production'
}

/** The one answer to "may this person edit right now", asked on every request. */
export function mayEdit(
  user: CopyInkUser,
  config: ResolvedConfig,
  local: boolean = usesLocalAuth(config),
): boolean {
  // Local dev signs itself in, so there is no identity to check against a list.
  return local || isAllowed(user, config.auth.allowlist)
}
