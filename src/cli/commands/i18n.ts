import { analyseLocaleParity, analyseUnreadable } from '../../manifest/analyse.js'
import type { Command, CommandResult } from './shared.js'
import { exitCodeFor } from './shared.js'

export const i18n: Command = async (ctx): Promise<CommandResult> => {
  if (ctx.config.locales.length < 2) {
    return {
      issues: [],
      lines: [`Only one locale (${ctx.config.defaultLocale}) is configured — nothing to compare.`],
      exitCode: 0,
    }
  }

  const options = { store: ctx.store, config: ctx.config }
  const issues = [...analyseUnreadable(options), ...analyseLocaleParity(options)]

  return {
    issues,
    lines: [
      `Compared ${ctx.config.locales.length} locales: ${ctx.config.locales.join(', ')} (default: ${ctx.config.defaultLocale}).`,
    ],
    exitCode: exitCodeFor(issues),
  }
}
