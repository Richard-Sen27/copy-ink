export type CopyComponentName = 'Copy' | 'Copy.Item' | 'Copy.List' | 'Copy.Image' | 'Copy.Rich'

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

export interface Manifest {
  readonly version: 1
  readonly generatedFrom: string
  readonly entries: readonly ManifestEntry[]
}
