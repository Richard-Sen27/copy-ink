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

/**
 * Keyed by runtime, not global: the backend is built from the runtime's root,
 * so a second `setupCopyInk` — which `next dev` does on every reload — must not
 * be handed services still pointing at the previous one.
 */
let cache = new WeakMap<CopyInkRuntime, CopyInkServices>()

/** Test and host hook for supplying a different auth provider or backend. */
export function setServices(next: Partial<CopyInkServices>): void {
  overrides = next
  cache = new WeakMap()
}

export function resetServices(): void {
  overrides = {}
  cache = new WeakMap()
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
  const existing = cache.get(runtime)
  if (existing) return existing

  const services: CopyInkServices = {
    auth: overrides.auth !== undefined ? overrides.auth : buildAuth(runtime),
    backend: overrides.backend ?? buildBackend(runtime),
  }

  cache.set(runtime, services)
  return services
}
