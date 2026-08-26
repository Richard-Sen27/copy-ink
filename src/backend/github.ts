import { CopyInkError } from '../core/errors.js'
import type { TokenSource } from './github-token.js'
import type { CommitAuthor, CommitResult, ContentBackend, FileChange } from './types.js'
import { assertSafeWritePath } from './validate.js'

const GITHUB_API = 'https://api.github.com'
const FILE_MODE = '100644'

export interface GitHubBackendOptions {
  /** `owner/repo`. */
  readonly repo: string
  readonly branch: string
  readonly tokens: TokenSource
  readonly fetchImpl?: typeof fetch
  readonly apiBase?: string
}

interface TreeEntry {
  path: string
  mode: typeof FILE_MODE
  type: 'blob'
  sha: string | null
}

/**
 * Commits through the Git Data API rather than the Contents API. The Contents
 * API writes one file per call, so a changeset carrying text plus two images
 * could not land as a single commit — which is the whole point.
 */
export class GitHubBackend implements ContentBackend {
  readonly name = 'github'

  private readonly repo: string
  private readonly branch: string
  private readonly tokens: TokenSource
  private readonly fetchImpl: typeof fetch
  private readonly apiBase: string

  constructor(options: GitHubBackendOptions) {
    this.repo = options.repo
    this.branch = options.branch
    this.tokens = options.tokens
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis)
    this.apiBase = options.apiBase ?? GITHUB_API
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.tokens.token()

    const response = await this.fetchImpl(`${this.apiBase}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'content-type': 'application/json',
        ...(init.headers ?? {}),
      },
    })

    if (!response.ok) {
      const detail = await response.text()
      throw new CopyInkError(
        'BACKEND_ERROR',
        `GitHub ${init.method ?? 'GET'} ${path} failed (${response.status}): ${detail.slice(0, 300)}`,
        { status: response.status, path },
      )
    }

    return (await response.json()) as T
  }

  async headSha(): Promise<string | null> {
    const ref = await this.call<{ object: { sha: string } }>(
      `/repos/${this.repo}/git/ref/heads/${encodeURIComponent(this.branch)}`,
    )
    return ref.object.sha
  }

  async read(path: string): Promise<Uint8Array> {
    const file = await this.call<{ content: string; encoding: string }>(
      `/repos/${this.repo}/contents/${encodeURI(path)}?ref=${encodeURIComponent(this.branch)}`,
    )

    const binary = atob(file.content.replace(/\n/g, ''))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return bytes
  }

  async list(prefix: string): Promise<string[]> {
    const tree = await this.call<{ tree: Array<{ path: string; type: string }> }>(
      `/repos/${this.repo}/git/trees/${encodeURIComponent(this.branch)}?recursive=1`,
    )

    return tree.tree
      .filter((entry) => entry.type === 'blob' && entry.path.startsWith(prefix))
      .map((entry) => entry.path)
      .sort()
  }

  async commit(
    changes: readonly FileChange[],
    baseSha: string | null,
    message: string,
    author?: CommitAuthor,
  ): Promise<CommitResult> {
    if (changes.length === 0) {
      return { ok: false, code: 'BACKEND_ERROR', error: 'Nothing to commit.' }
    }

    // Ahead of the try, and ahead of any request: the tree API would take
    // whatever path it is given, and a refused write should cost no round trip.
    for (const change of changes) assertSafeWritePath(change.path)

    try {
      const head = await this.headSha()

      // The changeset carries the commit it was built against. If the ref has
      // moved, the write is rejected rather than merged — v1 does not merge.
      if (baseSha && head && baseSha !== head) {
        return {
          ok: false,
          code: 'STALE_BASE',
          error: 'The branch has moved since this session started.',
        }
      }

      const parent = head
      if (!parent) {
        return { ok: false, code: 'BACKEND_ERROR', error: `Branch "${this.branch}" has no commits.` }
      }

      const parentCommit = await this.call<{ tree: { sha: string } }>(
        `/repos/${this.repo}/git/commits/${parent}`,
      )

      const entries: TreeEntry[] = []
      for (const change of changes) {
        if (change.delete) {
          entries.push({ path: change.path, mode: FILE_MODE, type: 'blob', sha: null })
          continue
        }

        const blob = await this.call<{ sha: string }>(`/repos/${this.repo}/git/blobs`, {
          method: 'POST',
          body: JSON.stringify({
            content: change.content ?? '',
            encoding: change.encoding === 'base64' ? 'base64' : 'utf-8',
          }),
        })

        entries.push({ path: change.path, mode: FILE_MODE, type: 'blob', sha: blob.sha })
      }

      const tree = await this.call<{ sha: string }>(`/repos/${this.repo}/git/trees`, {
        method: 'POST',
        body: JSON.stringify({ base_tree: parentCommit.tree.sha, tree: entries }),
      })

      const commit = await this.call<{ sha: string; html_url?: string }>(
        `/repos/${this.repo}/git/commits`,
        {
          method: 'POST',
          body: JSON.stringify({
            message,
            tree: tree.sha,
            parents: [parent],
            ...(author ? { author: { ...author, date: new Date().toISOString() } } : {}),
          }),
        },
      )

      await this.call(`/repos/${this.repo}/git/refs/heads/${encodeURIComponent(this.branch)}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha: commit.sha, force: false }),
      })

      return {
        ok: true,
        sha: commit.sha,
        ...(commit.html_url ? { url: commit.html_url } : {}),
      }
    } catch (cause) {
      return {
        ok: false,
        code: 'BACKEND_ERROR',
        error: cause instanceof Error ? cause.message : 'Commit failed.',
      }
    }
  }
}
