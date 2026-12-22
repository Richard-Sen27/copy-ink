import { issue, type Issue } from '../../core/errors.js'
import { collectImageNodes, isRemoteSrc } from '../../core/images.js'
import { CONTENT_EXTENSIONS } from '../../core/paths.js'
import { analyseUnreadable, contentFiles, readContentFile } from '../../manifest/analyse.js'
import { listSourceFiles } from '../../manifest/build.js'
import type { Command, CommandResult } from './shared.js'

/** All text an image could be named in by its public path: content and code. */
function mentions(ctx: Parameters<Command>[0]): string {
  const { store, fs } = ctx
  const out = listSourceFiles(ctx.root, fs).map((file) => fs.readFile(`${ctx.root}/${file}`))

  // The whole tree, not just what the config knows about: a folder the config
  // forgot is a reason to keep its images, not to delete them.
  const walk = (dir: string): void => {
    for (const entry of fs.readdir(dir)) {
      const path = `${dir}/${entry}`
      if (fs.isDirectory(path)) walk(path)
      else if (CONTENT_EXTENSIONS.some((extension) => entry.endsWith(extension))) out.push(fs.readFile(path))
    }
  }

  walk(store.contentRoot)
  return out.join('\n')
}

/**
 * Finds files in the public mirror that nothing references.
 *
 * A relative `src` may resolve to either the current locale's mirror or the
 * default locale's, so both are counted as referenced. A path from the site
 * root can turn up anywhere — an image node, a Markdown link, a component —
 * so for those a mention is enough.
 */
export function findOrphans(ctx: Parameters<Command>[0]): string[] {
  const referenced = new Set<string>()
  const { store, config } = ctx

  for (const file of contentFiles(ctx)) {
    const { data } = readContentFile(store, file.path)

    const mirrorIn = (locale: string): string =>
      file.collection === null
        ? store.mirrorFor(file.scope!, locale)
        : store.collectionMirrorFor(file.collection, file.slug!, locale)

    for (const { src } of collectImageNodes(data)) {
      if (isRemoteSrc(src) || src.startsWith('/')) continue
      referenced.add(`${mirrorIn(file.locale)}/${src}`)
      referenced.add(`${mirrorIn(config.defaultLocale)}/${src}`)
    }
  }

  const text = mentions(ctx)
  const isMentioned = (path: string): boolean =>
    text.includes(`/${path}`) || text.includes(`/${encodeURI(path)}`)

  const orphans: string[] = []

  const walk = (publicRelativeDir: string): void => {
    const absolute = store.publicPath(publicRelativeDir)
    if (!ctx.fs.isDirectory(absolute)) return

    for (const entry of ctx.fs.readdir(absolute).sort()) {
      const childRelative = `${publicRelativeDir}/${entry}`
      if (ctx.fs.isDirectory(store.publicPath(childRelative))) walk(childRelative)
      else if (!referenced.has(childRelative) && !isMentioned(childRelative)) orphans.push(childRelative)
    }
  }

  walk(config.imageMirror)
  return orphans
}

export const prune: Command = async (ctx, args): Promise<CommandResult> => {
  // An unreadable file cannot say which images it uses, and guessing "none"
  // would delete them.
  const unreadable = analyseUnreadable(ctx)
  if (unreadable.length > 0) {
    return {
      issues: unreadable,
      lines: ['Nothing was checked: some content files cannot be read, so their images would look unused.'],
      exitCode: 1,
    }
  }

  const orphans = findOrphans(ctx)
  const shouldDelete = args.flags.has('delete') || args.flags.has('yes')

  if (orphans.length === 0) {
    return { issues: [], lines: ['No orphaned images found.'], exitCode: 0 }
  }

  if (!shouldDelete) {
    const issues: Issue[] = orphans.map((path) =>
      issue('warning', 'orphan-image', `${path} is not referenced by any content file.`, {
        file: `${ctx.config.publicDir}/${path}`,
      }),
    )

    return {
      issues,
      lines: [
        `${orphans.length} orphaned image${orphans.length === 1 ? '' : 's'} found.`,
        'Re-run with --delete to remove them.',
      ],
      exitCode: 0,
    }
  }

  for (const path of orphans) ctx.fs.remove(ctx.store.publicPath(path))

  return {
    issues: [],
    lines: [
      `Deleted ${orphans.length} orphaned image${orphans.length === 1 ? '' : 's'}:`,
      ...orphans.map((path) => `  ${ctx.config.publicDir}/${path}`),
    ],
    exitCode: 0,
  }
}
