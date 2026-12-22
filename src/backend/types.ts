export interface FileChange {
  /** Repo-relative path. */
  readonly path: string
  /** Omitted for a deletion. */
  readonly content?: string
  readonly encoding?: 'utf-8' | 'base64'
  readonly delete?: boolean
  /**
   * Takes the bytes of this existing file, unchanged, in place of `content`.
   * It is read before anything in the same commit is written or deleted.
   */
  readonly from?: string
}

export interface CommitAuthor {
  readonly name: string
  readonly email: string
}

export type CommitResult =
  | { readonly ok: true; readonly sha: string; readonly url?: string }
  | { readonly ok: false; readonly code: 'STALE_BASE' | 'BACKEND_ERROR'; readonly error: string }

/** The branch as it is right now, at one commit. */
export interface ContentSnapshot {
  readonly sha: string
  /** Every file on the branch: repo path to git blob id. */
  readonly files: ReadonlyMap<string, string>
  read(path: string): Promise<Uint8Array>
}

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
  /**
   * The content a publish has to be applied to. A deployed site only has the
   * files it was built with, which are behind the branch until the next deploy
   * finishes — editing those would undo whatever was published in between.
   *
   * Resolves to null when the site's own files are the current content. A
   * backend without this method is given edits of the deployed files, together
   * with the client's `baseSha`, and has to reject a moved branch itself.
   */
  snapshot?(): Promise<ContentSnapshot | null>
  commit(
    changes: readonly FileChange[],
    baseSha: string | null,
    message: string,
    author?: CommitAuthor,
  ): Promise<CommitResult>
}
