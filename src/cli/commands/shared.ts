import type { CliContext } from '../context.js'
import type { Issue } from '../../core/errors.js'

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

export function exitCodeFor(issues: readonly Issue[]): number {
  return issues.some((issue) => issue.severity === 'error') ? 1 : 0
}
