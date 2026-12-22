import type { Issue } from '../core/errors.js'
import type { ContentFs } from '../core/fs.js'
import { reexportsCopy, resolveCopyAlias, scanSource } from './scanner.js'
import { detectAppDir, isDynamicSegment, routePatternForFile, routeScopeForFile } from './routes.js'
import type { CollectionRoute, Manifest, ManifestEntry, ManifestRead } from './types.js'

const SOURCE_EXTENSIONS = ['.tsx', '.jsx', '.ts', '.js', '.mts', '.mjs']
const SKIP_DIRECTORIES = new Set([
  'node_modules',
  '.next',
  '.git',
  'dist',
  'build',
  'out',
  'coverage',
  '.copy-ink',
  '.turbo',
  '.vercel',
])

export interface BuildManifestOptions {
  readonly root: string
  readonly fs: ContentFs
  /** Defaults to whichever of `app` or `src/app` exists. */
  readonly appDir?: string
}

export interface BuildManifestResult {
  readonly manifest: Manifest
  readonly issues: Issue[]
  readonly filesScanned: number
}

function join(root: string, path: string): string {
  return root === '' ? path : `${root}/${path}`
}

/** Every source file worth scanning, as project-relative paths. */
export function listSourceFiles(root: string, fs: ContentFs): string[] {
  const out: string[] = []

  const walk = (relative: string): void => {
    const absolute = join(root, relative)

    for (const entry of fs.readdir(absolute).sort()) {
      if (entry.startsWith('.') && entry !== '.') continue

      const childRelative = relative === '' ? entry : `${relative}/${entry}`

      if (fs.isDirectory(join(root, childRelative))) {
        if (SKIP_DIRECTORIES.has(entry)) continue
        walk(childRelative)
        continue
      }

      if (SOURCE_EXTENSIONS.some((extension) => entry.endsWith(extension))) {
        out.push(childRelative)
      }
    }
  }

  walk('')
  return out
}

/**
 * Works out where each collection's items are rendered.
 *
 * A collection is usually named twice: once by a `Copy.List` on an index route
 * and once by a `Copy.Item` on the item route. Only the second can address a
 * single item, so the route has to carry exactly one dynamic segment — with
 * two, nothing here could know what to put in the other.
 */
export function collectionRoutes(
  entries: readonly ManifestEntry[],
  appDir: string | null,
): CollectionRoute[] {
  if (!appDir) return []

  const candidates = new Map<string, string[]>()

  for (const entry of entries) {
    if (!entry.collection) continue

    const pattern = routePatternForFile(entry.file, { appDir })
    if (!pattern) continue
    if (pattern.split('/').filter(isDynamicSegment).length !== 1) continue

    const known = candidates.get(entry.collection) ?? []
    if (!known.includes(pattern)) known.push(pattern)
    candidates.set(entry.collection, known)
  }

  // Shallowest wins, then alphabetical — arbitrary, but stable across runs.
  return [...candidates]
    .map(([collection, patterns]) => ({
      collection,
      pattern: patterns.sort(
        (a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b),
      )[0]!,
    }))
    .sort((a, b) => a.collection.localeCompare(b.collection))
}

/**
 * Scans JSX at build time.
 *
 * Runtime registration alone is insufficient: a field inside a branch that
 * never renders would never register, so the editor could not offer it as a
 * placeholder. A static scan sees every usage.
 */
export function buildManifest(options: BuildManifestOptions): BuildManifestResult {
  const { root, fs } = options
  const appDir = options.appDir ?? detectAppDir(root, { exists: (p) => fs.isDirectory(p) })

  const entries: ManifestEntry[] = []
  const reads: ManifestRead[] = []
  const issues: Issue[] = []
  const files = listSourceFiles(root, fs)

  const sources = files
    .map((file) => ({ file, source: fs.readFile(join(root, file)) }))
    // Cheap rejection before the scanner touches the file at all.
    .filter(({ source }) => /copy-ink|\bCopy\b|\.\s*(?:get|raw|has|all)\b/.test(source))

  const projectReexports = sources.some(({ source }) => reexportsCopy(source))

  // Without either reader anywhere, every `.get('x')` belongs to someone else.
  const usesReader = sources.some(({ source }) => /\b(?:getCopy|useCopy)\b/.test(source))

  for (const { file, source } of sources) {
    const result = scanSource(source, file, {
      alias: resolveCopyAlias(source, projectReexports),
      routeScope: appDir ? routeScopeForFile(file, { appDir }) : null,
    })

    entries.push(...result.entries)
    issues.push(...result.issues)
    if (usesReader) reads.push(...result.reads)
  }

  return {
    manifest: {
      version: 1,
      generatedFrom: appDir ?? '.',
      entries,
      collectionRoutes: collectionRoutes(entries, appDir),
      reads,
    },
    issues,
    filesScanned: files.length,
  }
}
