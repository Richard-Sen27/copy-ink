import { isImageNode, isRemoteSrc } from '../../core/images.js'
import { issue, type Issue } from '../../core/errors.js'
import { isPlainObject } from '../../core/path-expr.js'
import { safeRead } from '../../manifest/analyse.js'
import type { Command, CommandResult } from './shared.js'

/** Every image node anywhere in a parsed document. */
function collectImageNodes(data: unknown, out: unknown[] = []): unknown[] {
  if (Array.isArray(data)) {
    for (const item of data) collectImageNodes(item, out)
    return out
  }

  if (!isPlainObject(data)) return out

  if (isImageNode(data)) {
    out.push(data)
    return out
  }

  for (const value of Object.values(data)) collectImageNodes(value, out)
  return out
}

/**
 * Finds files in the public mirror that no content file references.
 *
 * A relative `src` may resolve to either the current locale's mirror or the
 * default locale's, so both are counted as referenced.
 */
export function findOrphans(ctx: Parameters<Command>[0]): string[] {
  const referenced = new Set<string>()
  const { store, config } = ctx

  const note = (scopeMirror: string, defaultMirror: string, src: string): void => {
    if (isRemoteSrc(src) || src.startsWith('/')) return
    referenced.add(`${scopeMirror}/${src}`)
    referenced.add(`${defaultMirror}/${src}`)
  }

  for (const locale of config.locales) {
    for (const entry of store.listScopes(locale)) {
      const content = safeRead(store, entry.scope, locale)
      if (!content) continue

      for (const node of collectImageNodes(content.data)) {
        if (!isImageNode(node)) continue
        note(store.mirrorFor(entry.scope, locale), store.mirrorFor(entry.scope, config.defaultLocale), node.src)
      }
    }

    for (const name of Object.keys(config.collections)) {
      for (const item of store.listCollectionItems(name, locale)) {
        for (const node of collectImageNodes(item.data)) {
          if (!isImageNode(node)) continue
          note(
            store.collectionMirrorFor(name, item.slug, locale),
            store.collectionMirrorFor(name, item.slug, config.defaultLocale),
            node.src,
          )
        }
      }
    }
  }

  const orphans: string[] = []

  const walk = (publicRelativeDir: string): void => {
    const absolute = store.publicPath(publicRelativeDir)
    if (!ctx.fs.isDirectory(absolute)) return

    for (const entry of ctx.fs.readdir(absolute).sort()) {
      const childRelative = `${publicRelativeDir}/${entry}`
      if (ctx.fs.isDirectory(store.publicPath(childRelative))) walk(childRelative)
      else if (!referenced.has(childRelative)) orphans.push(childRelative)
    }
  }

  walk(config.imageMirror)
  return orphans
}

export const prune: Command = async (ctx, args): Promise<CommandResult> => {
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
