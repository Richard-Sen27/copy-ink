export interface FileChange {
  /** Repo-relative path. */
  readonly path: string
  /** Omitted for a deletion. */
  readonly content?: string
  readonly encoding?: 'utf-8' | 'base64'
  readonly delete?: boolean
}

export interface CommitAuthor {
  readonly name: string
  readonly email: string
}

export type CommitResult =
  | { readonly ok: true; readonly sha: string; readonly url?: string }
  | { readonly ok: false; readonly code: 'STALE_BASE' | 'BACKEND_ERROR'; readonly error: string }

/**
 * How files get written. Deliberately separate from `AuthProvider`, which
 * answers who the user is — the split is what lets a GitHub App commit on a
 * client's behalf without the client ever holding repo write access, and what
 * lets `next dev` write straight to disk with no forge round trip.
 */
export interface ContentBackend {
  readonly name: string
  read(path: string): Promise<Uint8Array>
  list(prefix: string): Promise<string[]>
  /** Current commit on the target branch, or null for backends without one. */
  headSha(): Promise<string | null>
  commit(
    changes: readonly FileChange[],
    baseSha: string | null,
    message: string,
    author?: CommitAuthor,
  ): Promise<CommitResult>
}
