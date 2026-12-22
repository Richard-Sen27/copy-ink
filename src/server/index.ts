import type { CopyInkConfig } from '../config/index.js'
import { nodeFs } from '../core/node-fs.js'
import {
  setupCopyInk as baseSetup,
  type CopyInkRuntime,
  type SetupOptions,
} from './runtime.js'

export type CopyInkSetupOptions = Omit<SetupOptions, 'fs'> & Partial<Pick<SetupOptions, 'fs'>>

/**
 * Registers the project's config.
 *
 * Call it at module scope from a module your root layout imports, so it runs
 * once per process before anything renders:
 *
 * ```ts
 * // copy-ink.setup.ts
 * import { setupCopyInk } from 'copy-ink/server'
 * import config from './copy-ink.config'
 * export default setupCopyInk(config)
 * ```
 */
export function setupCopyInk(
  config: CopyInkConfig,
  options: CopyInkSetupOptions = {},
): CopyInkRuntime {
  return baseSetup(config, { fs: nodeFs, ...options })
}

export { getRuntime, peekRuntime, resetRuntime, PATH_HEADER } from './runtime.js'
export type { CopyInkRuntime, SetupOptions } from './runtime.js'

export { getCopy, getItem, getList, getSlugs } from './api.js'
export type { CopyReader, GetCopyOptions, GetItemOptions, GetListOptions } from './api.js'

export { getOptions } from './options.js'
export type { GetOptionsRequest, OptionReader } from './options.js'
export { setCopyLocale } from './request-defaults.js'

export { CopyProvider } from './provider.js'
export type { CopyProviderProps } from './provider.js'

export { CopyInkScripts } from './scripts.js'
export { generateMetadata, getMetadata } from './metadata.js'
export type { CopyMetadata } from './metadata.js'

export { createCopyInkHandler, safeReturnPath } from './handler.js'
export type { CopyInkRouteHandlers } from './handler.js'

export {
  MemorySessionStore,
  SESSION_COOKIE,
  toPublicSession,
} from './session.js'
export { SignedSessionStore, sessionStoreFromEnv, SESSION_SECRET_ENV } from './signed-sessions.js'
export type { SignedSessionStoreOptions } from './signed-sessions.js'
export type { CopyInkUser, EditorSession, PublicSession, SessionStore } from './session.js'

export { getServices, setServices, resetServices } from './services.js'
export type { CopyInkServices } from './services.js'

export { GitHubAuthProvider, gitHubAuthFromEnv } from '../auth/github.js'
export { LocalAuthProvider, LOCAL_AUTH_ID } from '../auth/local.js'
export { isAllowed } from '../auth/types.js'
export type { AuthProvider } from '../auth/types.js'

export { GitHubBackend } from '../backend/github.js'
export { GitHubAppTokenProvider, StaticTokenProvider, tokenSourceFromEnv } from '../backend/github-token.js'
export { LocalBackend } from '../backend/local.js'
export { buildCommitMessage, buildFileChanges } from '../backend/apply.js'
export type { CommitResult, ContentBackend, FileChange } from '../backend/types.js'

export { ContentStore } from '../content/store.js'
export { nodeFs } from '../core/node-fs.js'
export type { ContentFs } from '../core/fs.js'
