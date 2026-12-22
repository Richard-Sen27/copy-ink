export type CopyComponentName = 'Copy' | 'Copy.Item' | 'Copy.List' | 'Copy.Each' | 'Copy.Image' | 'Copy.Rich'

export type ScopeSource = 'prop' | 'collection' | 'route' | 'unknown'

export interface ManifestEntry {
  readonly component: CopyComponentName
  /** Null for `Copy.Item` and `Copy.List`, which address an item, not a field. */
  readonly field: string | null
  /** Resolved scope, or null when it cannot be known without running the app. */
  readonly scope: string | null
  readonly scopeSource: ScopeSource
  readonly collection: string | null
  /** Item slug when written as a literal; null when it comes from a variable. */
  readonly item: string | null
  readonly locale: string | null
  readonly file: string
  readonly line: number
  readonly column: number
}

/** A key read through `getCopy()` or `useCopy()` rather than rendered by `<Copy>`. */
export interface ManifestRead {
  /** `*` stands for a computed part. Null when all of it is, or everything is read at once. */
  readonly field: string | null
  /** Null when the scope cannot be known without running the app. */
  readonly scope: string | null
  readonly file: string
  readonly line: number
  readonly column: number
}

/** Where one collection's items are rendered, for the editor's "Open" action. */
export interface CollectionRoute {
  readonly collection: string
  /** URL pattern with its one dynamic segment intact, e.g. `/blog/[slug]`. */
  readonly pattern: string
}

export interface Manifest {
  readonly version: 1
  readonly generatedFrom: string
  readonly entries: readonly ManifestEntry[]
  readonly collectionRoutes: readonly CollectionRoute[]
  /** Absent from a manifest written before reads were tracked. */
  readonly reads?: readonly ManifestRead[]
}
