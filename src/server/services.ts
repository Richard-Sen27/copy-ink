import type { AuthProvider } from '../auth/types.js'
import { gitHubAuthFromEnv } from '../auth/github.js'
import { LocalAuthProvider } from '../auth/local.js'
import { GitHubBackend } from '../backend/github.js'
import { tokenSourceFromEnv } from '../backend/github-token.js'
import { LocalBackend } from '../backend/local.js'
import { nodeFs } from '../core/node-fs.js'
import type { ContentBackend } from '../backend/types.js'
import { CopyInkError } from '../core/errors.js'
import type { CopyInkRuntime } from './runtime.js'

export interface CopyInkServices {
  readonly auth: AuthProvider | null
  readonly backend: ContentBackend
}

let overrides: Partial<CopyInkServices> = {}
let cached: CopyInkServices | null = null

/** Test and host hook for supplying a different auth provider or backend. */
export function setServices(next: Partial<CopyInkServices>): void {
  overrides = next
  cached = null
}

export function resetServices(): void {
  overrides = {}
  cached = null
}

/**
 * The local backend writes to the working tree, so there is no remote to
 * authenticate against and `next dev` should need no credentials. Never in
 * production, whatever the config says.
 */
function buildAuth(runtime: CopyInkRuntime): AuthProvider | null {
  if (runtime.config.backend.type === 'local' && process.env.NODE_ENV !== 'production') {
    return new LocalAuthProvider()
  }

  return gitHubAuthFromEnv()
}

function buildBackend(runtime: CopyInkRuntime): ContentBackend {
  if (runtime.config.backend.type === 'local') {
    return new LocalBackend({
      root: runtime.store.root,
      fs: nodeFs,
      onWrite: () => runtime.store.invalidate(),
    })
  }

  const repo = runtime.config.backend.repo
  if (!repo) {
    throw new CopyInkError('CONFIG_INVALID', 'The GitHub backend needs `backend.repo`.')
  }

  const tokens = tokenSourceFromEnv()
  if (!tokens) {
    throw new CopyInkError(
      'CONFIG_INVALID',
      'No GitHub credentials found. Set COPY_INK_GITHUB_APP_ID, COPY_INK_GITHUB_PRIVATE_KEY and COPY_INK_GITHUB_INSTALLATION_ID, or COPY_INK_GITHUB_TOKEN.',
    )
  }

  return new GitHubBackend({ repo, branch: runtime.config.backend.branch, tokens })
}

export function getServices(runtime: CopyInkRuntime): CopyInkServices {
  if (cached) return cached

  cached = {
    auth: overrides.auth !== undefined ? overrides.auth : buildAuth(runtime),
    backend: overrides.backend ?? buildBackend(runtime),
  }

  return cached
}
