import { CopyInkError } from '../core/errors.js'
import { GITHUB_TIMEOUT_MS, fetchGitHub, sendWithinLimits } from './github-http.js'
import type { TokenSource } from './github-token.js'
import type {
  CommitAuthor,
  CommitResult,
  ContentBackend,
  ContentSnapshot,
  FileChange,
} from './types.js'
import { assertSafeWritePath } from './validate.js'

const GITHUB_API = 'https://api.github.com'
const FILE_MODE = '100644'
/** An image near the upload limit needs a while on a slow uplink. */
const UPLOAD_TIMEOUT_MS = 60_000

const STALE_BASE: CommitResult = {
  ok: false,
  code: 'STALE_BASE',
  error: 'The branch has moved since this session started.',
}

export interface GitHubBackendOptions {
  /** `owner/repo`. */
  readonly repo: string
  readonly branch: string
  readonly tokens: TokenSource
  readonly fetchImpl?: typeof fetch
  readonly apiBase?: string
}

interface TreeResponse {
  readonly tree: ReadonlyArray<{ path: string; type: string; sha: string }>
  readonly truncated?: boolean
}

function decodeBase64(content: string): Uint8Array {
  const binary = atob(content.replace(/\s/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** GitHub's own sentence about what went wrong, when it sent one. */
function reasonIn(body: string): string {
  try {
    const { message } = JSON.parse(body) as { message?: unknown }
    if (typeof message === 'string') return message
  } catch {
    // Not JSON: an outage page, which nobody needs to read in a toast.
  }
  return 'no further detail.'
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
  private tree: { readonly sha: string; readonly files: ReadonlyMap<string, string> } | null = null

  constructor(options: GitHubBackendOptions) {
    this.repo = options.repo
    this.branch = options.branch
    this.tokens = options.tokens
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis)
    this.apiBase = options.apiBase ?? GITHUB_API
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const method = init.method ?? 'GET'
    const timeout = path.endsWith('/git/blobs') ? UPLOAD_TIMEOUT_MS : GITHUB_TIMEOUT_MS

    const send = async (): Promise<Response> => {
      const token = await this.tokens.token()

      return fetchGitHub(
        this.fetchImpl,
        `${this.apiBase}${path}`,
        {
          ...init,
          // Next caches GET requests by default in places; the head never may be.
          cache: 'no-store',
          headers: {
            authorization: `Bearer ${token}`,
            accept: 'application/vnd.github+json',
            'x-github-api-version': '2022-11-28',
            'content-type': 'application/json',
            ...(init.headers ?? {}),
          },
        },
        timeout,
      )
    }

    let response = await sendWithinLimits(send)

    // An installation token can be revoked before it expires.
    if (response.status === 401 && this.tokens.invalidate) {
      this.tokens.invalidate()
      response = await sendWithinLimits(send)
    }

    if (!response.ok) {
      const detail = await response.text()
      throw new CopyInkError('BACKEND_ERROR', `GitHub answered ${response.status}: ${reasonIn(detail)}`, {
        status: response.status,
        method,
        path,
        detail: detail.slice(0, 1000),
      })
    }

    return (await response.json()) as T
  }

  async headSha(): Promise<string | null> {
    const ref = await this.call<{ object: { sha: string } }>(
      `/repos/${this.repo}/git/ref/heads/${encodeURIComponent(this.branch)}`,
    )
    return ref.object.sha
  }

  /**
   * One request for the head and one for the tree; file contents are fetched as
   * they are asked for. A commit never changes, so both are kept per commit, and
   * blobs across commits.
   */
  async snapshot(): Promise<ContentSnapshot> {
    const sha = (await this.headSha())!
    const files = await this.filesAt(sha)

    return {
      sha,
      files,
      read: async (path) => {
        const id = files.get(path)
        if (id === undefined) throw new CopyInkError('BACKEND_ERROR', `"${path}" is not on the branch.`)

        const blob = await this.call<{ content: string }>(`/repos/${this.repo}/git/blobs/${id}`)
        return decodeBase64(blob.content)
      },
    }
  }

  private async filesAt(sha: string): Promise<ReadonlyMap<string, string>> {
    if (this.tree?.sha === sha) return this.tree.files

    const files = new Map<string, string>()

    const walk = async (id: string, prefix: string): Promise<void> => {
      const url = `/repos/${this.repo}/git/trees/${id}`
      let tree = await this.call<TreeResponse>(`${url}?recursive=1`)
      // GitHub cuts very large trees short; one level at a time never is.
      const whole = !tree.truncated
      if (!whole) tree = await this.call<TreeResponse>(url)

      for (const entry of tree.tree) {
        if (entry.type === 'blob') files.set(`${prefix}${entry.path}`, entry.sha)
        else if (entry.type === 'tree' && !whole) await walk(entry.sha, `${prefix}${entry.path}/`)
      }
    }

    await walk(sha, '')
    this.tree = { sha, files }
    return files
  }

  async read(path: string): Promise<Uint8Array> {
    const file = await this.call<{ content: string; encoding: string }>(
      `/repos/${this.repo}/contents/${encodeURI(path)}?ref=${encodeURIComponent(this.branch)}`,
    )

    return decodeBase64(file.content)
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

  /**
   * Points the branch from one commit at the next. False when somebody else got
   * there first. GitHub words that differently depending on how close the race
   * was, and refuses for other reasons with the same status, so what decides is
   * whether the branch has moved.
   */
  private async moveHead(sha: string, parent: string): Promise<boolean> {
    try {
      await this.call(`/repos/${this.repo}/git/refs/heads/${encodeURIComponent(this.branch)}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha, force: false }),
      })
      return true
    } catch (cause) {
      if (!(cause instanceof CopyInkError)) throw cause

      if (cause.details.status === 422 || cause.details.status === 409) {
        if (/fast.?forward/i.test(String(cause.details.detail))) return false
        for (const wait of [0, 500]) {
          // The other update may be a moment from being visible.
          await new Promise((resolve) => setTimeout(resolve, wait))
          if ((await this.headSha()) !== parent) return false
        }
      }

      // No answer is not a no. Telling a client to publish again when the
      // commit did land would have them do it twice.
      if (cause.details.unanswered && (await this.headSha().catch(() => null)) === sha) return true
      throw cause
    }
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

      // `baseSha` is the commit these files were built from. If the ref has
      // moved, writing them could undo what moved it, so the caller has to look
      // again first.
      if (baseSha && head && baseSha !== head) return STALE_BASE

      const parent = head
      if (!parent) {
        return { ok: false, code: 'BACKEND_ERROR', error: `Branch "${this.branch}" has no commits.` }
      }

      const parentCommit = await this.call<{ tree: { sha: string } }>(
        `/repos/${this.repo}/git/commits/${parent}`,
      )

      const moved = changes.some((change) => change.from !== undefined)
      const existing = moved ? await this.filesAt(parent) : null

      const entries: TreeEntry[] = []
      for (const change of changes) {
        if (change.from !== undefined) {
          const sha = existing?.get(change.from)
          if (!sha) throw new CopyInkError('BACKEND_ERROR', `"${change.from}" is not on the branch.`)
          entries.push({ path: change.path, mode: FILE_MODE, type: 'blob', sha })
          continue
        }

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

      if (!(await this.moveHead(commit.sha, parent))) return STALE_BASE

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
