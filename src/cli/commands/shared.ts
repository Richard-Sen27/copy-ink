import type { CliContext } from '../context.js'
import type { Issue } from '../../core/errors.js'
import type { ContentFs } from '../../core/fs.js'

/** Where Next 16 and later look for the same thing under its new name. */
export const PROXY_FILES = ['proxy.ts', 'proxy.js', 'src/proxy.ts', 'src/proxy.js']

/** Where Next looks for middleware, in the order `doctor` and `init` prefer. */
export const MIDDLEWARE_FILES = [
  'middleware.ts',
  'middleware.js',
  'src/middleware.ts',
  'src/middleware.js',
]

export interface CommandResult {
  readonly issues: readonly Issue[]
  /** Informational output, printed above the issue list. */
  readonly lines: readonly string[]
  readonly exitCode: number
}

export interface CommandArgs {
  readonly flags: ReadonlySet<string>
  readonly options: ReadonlyMap<string, string>
  readonly positional: readonly string[]
}

export type Command = (ctx: CliContext, args: CommandArgs) => Promise<CommandResult>

/**
 * All a command gets before a config exists. `init` writes the config file the
 * other commands need, so it cannot be handed a loaded one.
 */
export interface ProjectContext {
  readonly root: string
  readonly fs: ContentFs
}

export type StandaloneCommand = (ctx: ProjectContext, args: CommandArgs) => Promise<CommandResult>

export function exitCodeFor(issues: readonly Issue[]): number {
  return issues.some((issue) => issue.severity === 'error') ? 1 : 0
}
