import type { ResolvedConfig } from '../config/resolve.js'
import type { ContentFs } from '../core/fs.js'
import type { CollectionRoute, Manifest, ManifestEntry } from '../manifest/types.js'

const MANIFEST_PATH = '.copy-ink/manifest.json'

/**
 * A manifest that is missing, stale or half-written must never stop the editor
 * from loading; navigation and labels degrade, editing does not.
 */
function readManifest(root: string, fs: ContentFs): Partial<Manifest> {
  const path = root === '' ? MANIFEST_PATH : `${root}/${MANIFEST_PATH}`

  try {
    const manifest = fs.exists(path) ? (JSON.parse(fs.readFile(path)) as unknown) : null
    return typeof manifest === 'object' && manifest !== null ? (manifest as Partial<Manifest>) : {}
  } catch {
    return {}
  }
}

/** Every `<Copy>` the scan found, or nothing when it never ran. */
export function readManifestEntries(root: string, fs: ContentFs): readonly ManifestEntry[] {
  const { entries } = readManifest(root, fs)
  return Array.isArray(entries) ? entries : []
}

/**
 * Where each collection's items are rendered, keyed by collection name.
 *
 * `copy-ink types` derives this from the JSX and writes it into the manifest;
 * an explicit `route` in the config wins over what the scan found. A project
 * that has never run `types` simply gets no "Open" action — the editor asks
 * for this and copes with an empty answer.
 */
export function readCollectionRoutes(
  root: string,
  fs: ContentFs,
  config: ResolvedConfig,
): Record<string, string> {
  const routes: Record<string, string> = {}
  const { collectionRoutes } = readManifest(root, fs)

  for (const entry of (Array.isArray(collectionRoutes) ? collectionRoutes : []) as CollectionRoute[]) {
    if (config.collections[entry.collection]) routes[entry.collection] = entry.pattern
  }

  for (const collection of Object.values(config.collections)) {
    if (collection.route) routes[collection.name] = collection.route
  }

  return routes
}
