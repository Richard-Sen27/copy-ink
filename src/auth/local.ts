import type { CopyInkUser } from '../server/session.js'
import type { AuthProvider } from './types.js'

export const LOCAL_AUTH_ID = 'local'

const DEV_USER: CopyInkUser = {
  login: 'local-dev',
  name: 'Local developer',
  email: 'dev@localhost',
  avatarUrl: null,
}

/**
 * Signs you straight in, with no forge round trip.
 *
 * This exists so `next dev` needs no GitHub App and no OAuth credentials: the
 * local backend writes to the working tree, so there is no remote to
 * authenticate against. It is only ever wired up outside production, and
 * `copy-ink doctor` says so when it is active.
 */
export class LocalAuthProvider implements AuthProvider {
  readonly id = LOCAL_AUTH_ID

  constructor(private readonly user: CopyInkUser = DEV_USER) {}

  /** Bounces straight back to the callback, so the flow is otherwise identical. */
  authorizeUrl({ redirectUri, state }: { redirectUri: string; state: string }): string {
    const url = new URL(redirectUri)
    url.searchParams.set('code', LOCAL_AUTH_ID)
    url.searchParams.set('state', state)
    return url.toString()
  }

  async exchange(): Promise<{ token: string; user: CopyInkUser }> {
    return { token: LOCAL_AUTH_ID, user: this.user }
  }

  async getUser(): Promise<CopyInkUser> {
    return this.user
  }
}
