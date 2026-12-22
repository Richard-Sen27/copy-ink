import { CopyInkError, issue } from '../../core/errors.js'
import { CONTENT_EXTENSIONS } from '../../core/paths.js'
import { contentFiles } from '../../manifest/analyse.js'
import { listSourceFiles } from '../../manifest/build.js'
import type { Command, CommandResult } from './shared.js'

interface Move {
  readonly from: string
  readonly to: string
}

/**
 * Plans the move of root-level content into `content/<defaultLocale>/`.
 *
 * The public image mirror moves alongside, so relative `src` values keep
 * resolving without a change.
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

interface Rewrite {
  readonly path: string
  readonly count: number
  readonly source: string
}

/**
 * Points `/content/about/hero.png` at where that image is about to be.
 *
 * Such a path names the mirror itself, so it is the one thing in a content file
 * the move breaks. The text is edited in place: comments, quoting and layout
 * are not this command's to change.
 */
function rewriteImagePaths(ctx: Parameters<Command>[0], moves: readonly Move[]): {
  content: Rewrite[]
  code: string[]
} {
  const { store, config, fs } = ctx
  const mirror = `${store.publicPath(config.imageMirror)}/`
  const names = moves.filter((move) => move.from.startsWith(mirror)).map((move) => move.from.slice(mirror.length))
  if (names.length === 0) return { content: [], code: [] }

  const escaped = names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  // Not preceded by a word: `https://other.site/content/about` is not ours.
  const pattern = new RegExp(`(?<![\\w.-])/${config.imageMirror}/(?=(?:${escaped})(?![\\w-]))`, 'g')

  const content = contentFiles(ctx).flatMap(({ path }): Rewrite[] => {
    const source = fs.readFile(path)
    const count = source.match(pattern)?.length ?? 0
    if (count === 0) return []
    return [{ path, count, source: source.replace(pattern, `$&${config.defaultLocale}/`) }]
  })

  const code = listSourceFiles(ctx.root, fs).filter((file) => fs.readFile(`${ctx.root}/${file}`).search(pattern) !== -1)
  return { content, code }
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

  const rewrites = rewriteImagePaths(ctx, moves)
  const rewritten = rewrites.content.map(
    ({ path, count }) => `  ${ctx.store.toRepoPath(path)} — ${count} image path${count === 1 ? '' : 's'} updated`,
  )

  const issues = rewrites.code.map((file) =>
    issue('warning', 'image-path-in-code', `${file} names an image under /${ctx.config.imageMirror}/ that this moves.`, {
      file,
      hint: `Add "${ctx.config.defaultLocale}/" after "/${ctx.config.imageMirror}/" there.`,
    }),
  )

  if (args.flags.has('dry-run')) {
    return {
      issues,
      lines: [`Would move ${moves.length} path${moves.length === 1 ? '' : 's'}:`, ...rendered, ...rewritten],
      exitCode: 0,
    }
  }

  // Edited before the move, while the paths they were read from still hold.
  for (const { path, source } of rewrites.content) ctx.fs.writeFile(path, source)
  for (const move of moves) ctx.fs.rename(move.from, move.to)
  ctx.store.invalidate()

  return {
    issues,
    lines: [
      `Moved ${moves.length} path${moves.length === 1 ? '' : 's'} into ${ctx.config.defaultLocale}/:`,
      ...rendered,
      ...rewritten,
      '',
      'Review with `git status` before committing.',
    ],
    exitCode: 0,
  }
}
