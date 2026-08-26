import type { ContentFs } from '../core/fs.js'
import type { CommitAuthor, CommitResult, ContentBackend, FileChange } from './types.js'
import { assertSafeWritePath } from './validate.js'

export interface LocalBackendOptions {
  readonly root: string
  readonly fs: ContentFs
  /** Called after a successful write so the content store can drop its cache. */
  readonly onWrite?: () => void
}

function join(root: string, path: string): string {
  return `${root.replace(/\/+$/g, '')}/${path.replace(/^\/+/, '')}`
}

/**
 * Writes straight to the working tree. In `next dev` this removes the GitHub
 * round trip entirely — edits land as ordinary file changes the dev can review
 * with `git diff` and commit themselves.
 */
export class LocalBackend implements ContentBackend {
  readonly name = 'local'

  private readonly root: string
  private readonly fs: ContentFs
  private readonly onWrite: (() => void) | undefined

  constructor(options: LocalBackendOptions) {
    this.root = options.root
    this.fs = options.fs
    this.onWrite = options.onWrite
  }

  async read(path: string): Promise<Uint8Array> {
    return this.fs.readBytes(join(this.root, path))
  }

  async list(prefix: string): Promise<string[]> {
    const base = join(this.root, prefix)
    const out: string[] = []

    const walk = (dir: string, relative: string): void => {
      for (const entry of this.fs.readdir(dir)) {
        const full = `${dir}/${entry}`
        const rel = relative === '' ? entry : `${relative}/${entry}`
        if (this.fs.isDirectory(full)) walk(full, rel)
        else out.push(prefix === '' ? rel : `${prefix}/${rel}`)
      }
    }

    if (this.fs.isDirectory(base)) walk(base, '')
    return out.sort()
  }

  /** There is no commit to race against when writing to the working tree. */
  async headSha(): Promise<string | null> {
    return null
  }

  /**
   * `baseSha`, `message` and `author` are accepted to satisfy `ContentBackend`
   * but have nowhere to go: writing to the working tree makes no commit, so
   * there is nothing to race against and nothing to attribute.
   */
  async commit(
    changes: readonly FileChange[],
    _baseSha?: string | null,
    _message?: string,
    _author?: CommitAuthor,
  ): Promise<CommitResult> {
    for (const change of changes) {
      // This writes to a developer's working tree, so it refuses a path that
      // escapes it even if something upstream let one through.
      assertSafeWritePath(change.path)
      const target = join(this.root, change.path)

      if (change.delete) {
        this.fs.remove(target)
        continue
      }

      const content = change.content ?? ''
      this.fs.writeFile(
        target,
        change.encoding === 'base64' ? base64ToBytes(content) : content,
      )
    }

    this.onWrite?.()
    return { ok: true, sha: 'local' }
  }
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}
