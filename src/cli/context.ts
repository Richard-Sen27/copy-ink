import { pathToFileURL } from 'node:url'
import type { CopyInkConfig } from '../config/index.js'
import { resolveConfig, type ResolvedConfig } from '../config/resolve.js'
import { ContentStore } from '../content/store.js'
import { CopyInkError, type Issue } from '../core/errors.js'
import type { ContentFs } from '../core/fs.js'
import { nodeFs } from '../core/node-fs.js'

export const CONFIG_FILENAMES = [
  'copy-ink.config.ts',
  'copy-ink.config.mts',
  'copy-ink.config.mjs',
  'copy-ink.config.js',
]

export const OUTPUT_DIR = '.copy-ink'

export interface CliContext {
  readonly root: string
  readonly configPath: string
  readonly config: ResolvedConfig
  readonly warnings: Issue[]
  readonly store: ContentStore
  readonly fs: ContentFs
}

export function findConfigFile(root: string, fs: ContentFs = nodeFs): string | null {
  for (const name of CONFIG_FILENAMES) {
    const candidate = root === '' ? name : `${root}/${name}`
    if (fs.exists(candidate)) return candidate
  }
  return null
}

async function importConfig(path: string): Promise<CopyInkConfig> {
  let module: { default?: unknown }

  try {
    module = (await import(pathToFileURL(path).href)) as { default?: unknown }
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause)
    throw new CopyInkError(
      'CONFIG_INVALID',
      `Could not load ${path}.\n${detail}\n\nNode imports the config directly. Below Node 22.18, use copy-ink.config.mjs rather than .ts.`,
      { path },
    )
  }

  if (!module.default || typeof module.default !== 'object') {
    throw new CopyInkError(
      'CONFIG_INVALID',
      `${path} must default-export its config: \`export default defineConfig({ ... })\`.`,
      { path },
    )
  }

  return module.default as CopyInkConfig
}

export interface LoadContextOptions {
  readonly root?: string
  readonly configPath?: string
  readonly fs?: ContentFs
}

export async function loadContext(options: LoadContextOptions = {}): Promise<CliContext> {
  const root = (options.root ?? process.cwd()).replace(/\/+$/g, '')
  const fs = options.fs ?? nodeFs

  const configPath = options.configPath ?? findConfigFile(root, fs)
  if (!configPath) {
    throw new CopyInkError(
      'CONFIG_INVALID',
      `No config found. Create one of: ${CONFIG_FILENAMES.join(', ')}`,
      { root },
    )
  }

  const raw = await importConfig(configPath)
  const { config, warnings } = resolveConfig(raw)

  return {
    root,
    configPath,
    config,
    warnings,
    fs,
    store: new ContentStore({ root, config, fs, cache: true }),
  }
}

export function outputPath(root: string, filename: string): string {
  return `${root === '' ? '.' : root}/${OUTPUT_DIR}/${filename}`
}
