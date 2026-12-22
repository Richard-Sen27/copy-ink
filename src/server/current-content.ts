import type { ContentSnapshot } from '../backend/types.js'
import { ContentStore } from '../content/store.js'
import type { ContentFs } from '../core/fs.js'
import type { CopyInkRuntime } from './runtime.js'
import { getServices } from './services.js'

export interface CurrentContent {
  readonly store: ContentStore
  /** Commit the store reads from; null when it reads the site's own files. */
  readonly sha: string | null
  /**
   * False when the backend cannot say what is on its branch, so these are the
   * deployed files and may be behind it.
   */
  readonly current: boolean
}

const BLOB_CONCURRENCY = 8

/** The id git gives a file's contents, which is how a tree listing names them. */
async function gitBlobId(bytes: Uint8Array): Promise<string> {
  const header = new TextEncoder().encode(`blob ${bytes.byteLength}\0`)
  const input = new Uint8Array(header.byteLength + bytes.byteLength)
  input.set(header)
  input.set(bytes, header.byteLength)

  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-1', input))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * A branch as a read-only filesystem. Content files are already in memory;
 * everything else is only known to exist, which is all that is asked of images.
 */
function snapshotFs(paths: Iterable<string>, contents: ReadonlyMap<string, Uint8Array>): ContentFs {
  const files = new Set(paths)
  const directories = new Map<string, Set<string>>()

  for (const path of files) {
    const segments = path.split('/')
    for (let depth = segments.length - 1; depth >= 0; depth -= 1) {
      const parent = segments.slice(0, depth).join('/')
      const known = directories.get(parent)
      if (known) {
        known.add(segments[depth]!)
        break
      }
      directories.set(parent, new Set([segments[depth]!]))
    }
  }

  const readBytes = (path: string): Uint8Array => {
    const bytes = contents.get(path)
    if (!bytes) throw new Error(`"${path}" was not loaded from the branch.`)
    return bytes
  }
  const readOnly = (): never => {
    throw new Error('A branch snapshot is read-only; writes go through the backend.')
  }

  return {
    exists: (path) => files.has(path) || directories.has(path),
    isDirectory: (path) => directories.has(path),
    readdir: (path) => [...(directories.get(path) ?? [])].sort(),
    readBytes,
    readFile: (path) => new TextDecoder().decode(readBytes(path)),
    writeFile: readOnly,
    remove: readOnly,
    rename: readOnly,
  }
}

interface Cache {
  sha: string
  store: ContentStore
  /** Keyed by git blob id, so an unchanged file is never fetched twice. */
  blobs: Map<string, Uint8Array>
}

const caches = new WeakMap<CopyInkRuntime, Cache>()

async function loadBlobs(
  runtime: CopyInkRuntime,
  snapshot: ContentSnapshot,
  known: ReadonlyMap<string, Uint8Array>,
): Promise<{ contents: Map<string, Uint8Array>; blobs: Map<string, Uint8Array> }> {
  const { config, store, fs } = runtime
  const contents = new Map<string, Uint8Array>()
  const blobs = new Map<string, Uint8Array>()

  const paths = [...snapshot.files.keys()].filter(
    (path) => path.startsWith(`${config.contentDir}/`) && /\.ya?ml$/.test(path),
  )

  const load = async (path: string): Promise<void> => {
    const id = snapshot.files.get(path)!
    let bytes = known.get(id)

    if (!bytes) {
      // Almost everything on the branch is what this site was built from, so
      // the copy on disk usually saves the request.
      const deployed = store.root === '' ? path : `${store.root}/${path}`
      if (fs.exists(deployed) && !fs.isDirectory(deployed)) {
        const local = fs.readBytes(deployed)
        if ((await gitBlobId(local)) === id) bytes = local
      }
    }

    bytes ??= await snapshot.read(path)
    contents.set(path, bytes)
    blobs.set(id, bytes)
  }

  const queue = [...paths]
  await Promise.all(
    Array.from({ length: Math.min(BLOB_CONCURRENCY, queue.length) }, async () => {
      for (let path = queue.shift(); path !== undefined; path = queue.shift()) await load(path)
    }),
  )

  return { contents, blobs }
}

/**
 * The content as it is on the branch right now.
 *
 * What the site renders from is what it was *built* from. Between a publish and
 * the deploy that follows, those are different things — and an editor that read
 * the older one would hand back a page with the last publish undone.
 */
export async function currentContent(runtime: CopyInkRuntime): Promise<CurrentContent> {
  const { backend } = getServices(runtime)
  if (!backend.snapshot) return { store: runtime.store, sha: null, current: false }

  const snapshot = await backend.snapshot()
  if (!snapshot) return { store: runtime.store, sha: null, current: true }

  const cached = caches.get(runtime)
  if (cached?.sha === snapshot.sha) return { store: cached.store, sha: cached.sha, current: true }

  const { contents, blobs } = await loadBlobs(runtime, snapshot, cached?.blobs ?? new Map())
  const store = new ContentStore({
    root: '',
    config: runtime.config,
    fs: snapshotFs(snapshot.files.keys(), contents),
    cache: true,
  })

  caches.set(runtime, { sha: snapshot.sha, store, blobs })
  return { store, sha: snapshot.sha, current: true }
}
