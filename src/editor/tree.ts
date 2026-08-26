export interface ScopeNode {
  readonly scope: string
  /** Last path segment, or `/` for the site root. */
  readonly label: string
  readonly depth: number
  /**
   * False for a folder inferred from a child's path. Its route may well exist,
   * but with no content file there is nothing to edit there, so offering it as
   * a destination would be a promise the editor cannot keep.
   */
  readonly navigable: boolean
}

/**
 * Turns the flat list of content scopes into a tree, flattened back out with a
 * depth per row. Ancestors missing their own content file are filled in, so
 * `blog/archive` is never left dangling under a `blog` that is not shown.
 */
export function buildScopeTree(scopes: readonly string[]): ScopeNode[] {
  const present = new Set(scopes)
  const all = new Set(scopes)

  for (const scope of scopes) {
    const parts = scope.split('/')
    for (let i = 1; i < parts.length; i += 1) all.add(parts.slice(0, i).join('/'))
  }

  return [...all]
    // Codepoint order, not locale order: it is what puts `blog` above
    // `blog/archive` above `blogging`, since `/` sorts below every letter.
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((scope) => ({
      scope,
      label: scope === '' ? '/' : scope.slice(scope.lastIndexOf('/') + 1),
      depth: scope === '' ? 0 : scope.split('/').length,
      navigable: present.has(scope),
    }))
}
