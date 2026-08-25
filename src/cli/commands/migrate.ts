import { CopyInkError } from '../../core/errors.js'
import { CONTENT_EXTENSIONS } from '../../core/paths.js'
import type { Command, CommandResult } from './shared.js'

interface Move {
  readonly from: string
  readonly to: string
}

/**
 * Plans the move of root-level content into `content/<defaultLocale>/`.
 *
 * A pure file move: nothing inside the YAML is rewritten, and the public image
 * mirror moves alongside so relative `src` values keep resolving.
 */
export function planLocaleFolders(ctx: Parameters<Command>[0]): Move[] {
  const { config, store, fs } = ctx
  const contentRoot = store.contentRoot
  const target = `${contentRoot}/${config.defaultLocale}`

  if (fs.isDirectory(target)) {
    throw new CopyInkError(
      'AMBIGUOUS_LOCALE_LAYOUT',
      `${store.toRepoPath(target)} already exists — this project is already in foldered mode.`,
    )
  }

  const moves: Move[] = []
  const localeDirs = new Set(config.locales)

  for (const entry of fs.readdir(contentRoot).sort()) {
    const source = `${contentRoot}/${entry}`

    if (fs.isDirectory(source)) {
      // Other locales already sit in their own folder.
      if (localeDirs.has(entry)) continue
      moves.push({ from: source, to: `${target}/${entry}` })
      continue
    }

    if (CONTENT_EXTENSIONS.some((extension) => entry.endsWith(extension))) {
      moves.push({ from: source, to: `${target}/${entry}` })
    }
  }

  const mirrorRoot = store.publicPath(config.imageMirror)
  const mirrorTarget = `${mirrorRoot}/${config.defaultLocale}`

  if (fs.isDirectory(mirrorRoot) && !fs.isDirectory(mirrorTarget)) {
    for (const entry of fs.readdir(mirrorRoot).sort()) {
      if (localeDirs.has(entry)) continue
      moves.push({ from: `${mirrorRoot}/${entry}`, to: `${mirrorTarget}/${entry}` })
    }
  }

  return moves
}

export const migrate: Command = async (ctx, args): Promise<CommandResult> => {
  if (!args.flags.has('locale-folders')) {
    return {
      issues: [],
      lines: ['Usage: copy-ink migrate --locale-folders [--dry-run]'],
      exitCode: 1,
    }
  }

  const moves = planLocaleFolders(ctx)

  if (moves.length === 0) {
    return { issues: [], lines: ['Nothing to move.'], exitCode: 0 }
  }

  const rendered = moves.map(
    (move) => `  ${ctx.store.toRepoPath(move.from)} -> ${ctx.store.toRepoPath(move.to)}`,
  )

  if (args.flags.has('dry-run')) {
    return {
      issues: [],
      lines: [`Would move ${moves.length} path${moves.length === 1 ? '' : 's'}:`, ...rendered],
      exitCode: 0,
    }
  }

  for (const move of moves) ctx.fs.rename(move.from, move.to)
  ctx.store.invalidate()

  return {
    issues: [],
    lines: [
      `Moved ${moves.length} path${moves.length === 1 ? '' : 's'} into ${ctx.config.defaultLocale}/:`,
      ...rendered,
      '',
      'Review with `git status` before committing.',
    ],
    exitCode: 0,
  }
}
