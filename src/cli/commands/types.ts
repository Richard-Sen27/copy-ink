import { buildManifest } from '../../manifest/build.js'
import { generateTypes, TYPES_FILENAME } from '../../manifest/codegen.js'
import { outputPath } from '../context.js'
import { TSCONFIG_INCLUDE, tsconfigStatus } from '../scaffold.js'
import type { Command, CommandResult } from './shared.js'

export const MANIFEST_FILENAME = 'manifest.json'
export const IMAGE_HOSTS_FILENAME = 'image-hosts.json'

/** A JavaScript project has no tsconfig and nothing to add. */
function isIncluded(ctx: Parameters<Command>[0]): boolean {
  const path = `${ctx.root === '' ? '.' : ctx.root}/tsconfig.json`
  return !ctx.fs.exists(path) || tsconfigStatus(ctx.fs.readFile(path)) === 'included'
}

export const types: Command = async (ctx): Promise<CommandResult> => {
  const { manifest, filesScanned } = buildManifest({ root: ctx.root, fs: ctx.fs })

  const manifestPath = outputPath(ctx.root, MANIFEST_FILENAME)
  const typesPath = outputPath(ctx.root, TYPES_FILENAME)
  const hostsPath = outputPath(ctx.root, IMAGE_HOSTS_FILENAME)

  ctx.fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  ctx.fs.writeFile(typesPath, generateTypes({ manifest, store: ctx.store, config: ctx.config }))
  ctx.fs.writeFile(hostsPath, `${JSON.stringify(ctx.config.images.allowedHosts, null, 2)}\n`)

  return {
    issues: [],
    lines: [
      `Scanned ${filesScanned} source files, found ${manifest.entries.length} usages.`,
      `Wrote ${ctx.store.toRepoPath(manifestPath)}`,
      `Wrote ${ctx.store.toRepoPath(typesPath)}`,
      `Wrote ${ctx.store.toRepoPath(hostsPath)}`,
      ...(isIncluded(ctx) ? [] : ['', `Add "${TSCONFIG_INCLUDE}" to tsconfig "include" so the generated types are picked up.`]),
    ],
    exitCode: 0,
  }
}
