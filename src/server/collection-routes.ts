import type { ResolvedConfig } from '../config/resolve.js'
import type { ContentFs } from '../core/fs.js'
import type { CollectionRoute } from '../manifest/types.js'

const MANIFEST_PATH = '.copy-ink/manifest.json'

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
  const path = root === '' ? MANIFEST_PATH : `${root}/${MANIFEST_PATH}`

  try {
    if (fs.exists(path)) {
      const manifest = JSON.parse(fs.readFile(path)) as {
        collectionRoutes?: readonly CollectionRoute[]
      }

      for (const entry of manifest.collectionRoutes ?? []) {
        if (config.collections[entry.collection]) routes[entry.collection] = entry.pattern
      }
    }
  } catch {
    // A manifest that is missing, stale or half-written must never stop the
    // editor from loading; navigation degrades, editing does not.
  }

  for (const collection of Object.values(config.collections)) {
    if (collection.route) routes[collection.name] = collection.route
  }

  return routes
}
