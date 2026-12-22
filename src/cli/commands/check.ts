import { issue, type Issue } from '../../core/errors.js'
import { buildManifest } from '../../manifest/build.js'
import {
  analyseContent,
  analyseDeadKeys,
  analyseImageHosts,
  analyseLocaleCollisions,
  analyseMissingKeys,
  analyseUnreadable,
} from '../../manifest/analyse.js'
import type { Command, CommandResult } from './shared.js'
import { exitCodeFor } from './shared.js'

/** Both file forms for one scope must never resolve silently. */
function analyseAmbiguousFiles(ctx: Parameters<Command>[0]): Issue[] {
  const out: Issue[] = []

  for (const locale of ctx.config.locales) {
    const byScope = new Map<string, string[]>()

    for (const entry of ctx.store.listScopes(locale)) {
      const paths = byScope.get(entry.scope) ?? []
      paths.push(ctx.store.toRepoPath(entry.path))
      byScope.set(entry.scope, paths)
    }

    for (const [scope, paths] of byScope) {
      if (paths.length < 2) continue

      out.push(
        issue('error', 'ambiguous-content-file', `Scope "${scope || '/'}" resolves to ${paths.length} files.`, {
          file: paths[0]!,
          hint: `Keep one of: ${paths.join(', ')}`,
        }),
      )
    }
  }

  return out
}

export const check: Command = async (ctx, args): Promise<CommandResult> => {
  const { manifest, issues: scanIssues, filesScanned } = buildManifest({
    root: ctx.root,
    fs: ctx.fs,
  })

  const options = { manifest, store: ctx.store, config: ctx.config }

  const issues: Issue[] = [
    ...ctx.warnings,
    ...analyseUnreadable(options),
    ...analyseAmbiguousFiles(ctx),
    ...analyseContent(options),
    ...analyseImageHosts(options),
    ...analyseLocaleCollisions(options),
    ...scanIssues,
    ...analyseMissingKeys(options),
    ...(args.flags.has('no-dead-keys') ? [] : analyseDeadKeys(options)),
  ]

  return {
    issues,
    lines: [
      `Scanned ${filesScanned} source files and found ${manifest.entries.length} copy-ink usages.`,
    ],
    exitCode: exitCodeFor(issues),
  }
}
