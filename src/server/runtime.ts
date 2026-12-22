import { mayEdit } from '../auth/types.js'
import type { CopyInkConfig } from '../config/index.js'
import { resolveConfig, type ResolvedConfig } from '../config/resolve.js'
import { ContentStore } from '../content/store.js'
import { CopyInkError } from '../core/errors.js'
import type { ContentFs } from '../core/fs.js'
import { PATH_HEADER } from '../core/headers.js'
import { MemorySessionStore, SESSION_COOKIE, type EditorSession, type SessionStore } from './session.js'
import { sessionStoreFromEnv } from './signed-sessions.js'

export interface CopyInkRuntime {
  readonly config: ResolvedConfig
  readonly store: ContentStore
  readonly sessions: SessionStore
  /** For the few readers that need more of the project than its content. */
  readonly fs: ContentFs
  /** Pathname of the request being rendered, or null outside a request. */
  requestPath(): Promise<string | null>
  /**
   * The active editor session, or null. Short-circuits on draft mode before
   * reading cookies so a visitor's page stays statically renderable.
   */
  editorSession(): Promise<EditorSession | null>
}

export interface SetupOptions {
  /** Project root. Defaults to `process.cwd()`. */
  root?: string
  /** Required: supplied as the real filesystem by `copy-ink/server`. */
  fs: ContentFs
  cache?: boolean
  sessions?: SessionStore
  /** Overrides for tests and non-Next hosts. */
  requestPath?: () => Promise<string | null>
  editorSession?: () => Promise<EditorSession | null>
}

let current: CopyInkRuntime | null = null

async function nextHeaders(): Promise<Headers | null> {
  try {
    const mod = await import('next/headers')
    return await mod.headers()
  } catch {
    return null
  }
}

async function defaultRequestPath(): Promise<string | null> {
  const headers = await nextHeaders()
  return headers?.get(PATH_HEADER) ?? null
}

function makeDefaultEditorSession(
  sessions: SessionStore,
  config: ResolvedConfig,
): () => Promise<EditorSession | null> {
  return async () => {
    try {
      const mod = await import('next/headers')

      // Draft mode is checked first and on its own: when it is off — which is
      // every visitor request — nothing here reads cookies, so the route stays
      // statically renderable and ships zero editor markup.
      const draft = await mod.draftMode()
      if (!draft.isEnabled) return null

      const jar = await mod.cookies()
      const id = jar.get(SESSION_COOKIE)?.value
      if (!id) return null

      // Asked again on every page: someone taken off the allowlist should lose
      // the editor now, not whenever their session happens to run out.
      const session = await sessions.get(id)
      return session && mayEdit(session.user, config) ? session : null
    } catch {
      return null
    }
  }
}

/**
 * Internal setup. Hosts call the `setupCopyInk` re-exported from
 * `copy-ink/server`, which supplies the real filesystem.
 */
export function setupCopyInk(config: CopyInkConfig, options: SetupOptions): CopyInkRuntime {
  const { config: resolved } = resolveConfig(config)
  const sessions = options.sessions ?? sessionStoreFromEnv() ?? new MemorySessionStore()

  const store = new ContentStore({
    root: options.root ?? process.cwd(),
    config: resolved,
    fs: options.fs,
    ...(options.cache === undefined ? {} : { cache: options.cache }),
  })

  current = {
    config: resolved,
    store,
    sessions,
    fs: options.fs,
    requestPath: options.requestPath ?? defaultRequestPath,
    editorSession: options.editorSession ?? makeDefaultEditorSession(sessions, resolved),
  }

  return current
}

export function getRuntime(): CopyInkRuntime {
  if (!current) {
    throw new CopyInkError(
      'NOT_SET_UP',
      [
        'copy-ink has not been set up.',
        'Call setupCopyInk(config) at module scope in a module your root layout imports,',
        'and pass its result to createCopyInkHandler(copyInk) — a route handler is a separate',
        'entry point and does not share the layout module graph.',
      ].join(' '),
    )
  }
  return current
}

export function peekRuntime(): CopyInkRuntime | null {
  return current
}

/** Test hook; clears the process-wide runtime. */
export function resetRuntime(): void {
  current = null
}

/** Re-exported so `copy-ink/server` keeps one import surface. */
export { PATH_HEADER }
