import type { ResolvedConfig } from '../config/resolve.js'
import type { ContentStore, ScopeContent } from '../content/store.js'
import { isCopyInkError, issue, type Issue } from '../core/errors.js'
import { validateContentKeys } from '../core/naming.js'
import { collectFieldPaths, getAtPath, parseFieldPath } from '../core/path-expr.js'
import type { Manifest, ManifestEntry } from './types.js'

export interface AnalyseOptions {
  readonly manifest: Manifest
  readonly store: ContentStore
  readonly config: ResolvedConfig
}

const isPageEntry = (entry: ManifestEntry): boolean =>
  entry.field !== null && entry.scope !== null && entry.collection === null

/** Where a value for this scope would be written, or null if that is ambiguous. */
function safeWritePath(store: ContentStore, scope: string, locale: string): string | null {
  try {
    return store.toRepoPath(store.writePathFor(scope, locale))
  } catch (cause) {
    if (isCopyInkError(cause)) return null
    throw cause
  }
}

/**
 * Reads a scope without letting a structural problem abort the whole run.
 *
 * A scope that resolves to two files throws, and reporting that is exactly what
 * `copy-ink check` is for — so the analysers skip it and let the dedicated
 * check name it, rather than crashing on the first bad file.
 */
export function safeRead(
  store: ContentStore,
  scope: string,
  locale: string,
): ScopeContent | null {
  try {
    return store.read(scope, locale)
  } catch (cause) {
    if (isCopyInkError(cause)) return null
    throw cause
  }
}

/** Fields referenced from JSX but absent from every locale's YAML. */
export function analyseMissingKeys(options: AnalyseOptions): Issue[] {
  const { manifest, store, config } = options
  const out: Issue[] = []
  const seen = new Set<string>()

  for (const entry of manifest.entries) {
    if (!isPageEntry(entry)) continue

    const key = `${entry.scope}:${entry.field}`
    if (seen.has(key)) continue
    seen.add(key)

    const locales = entry.locale ? [entry.locale] : config.locales
    const present = locales.filter((locale) => {
      const content = safeRead(store, entry.scope!, locale)
      return content !== null && getAtPath(content.data, parseFieldPath(entry.field!)) !== undefined
    })

    if (present.length === 0) {
      const target = safeWritePath(store, entry.scope!, config.defaultLocale)

      out.push(
        issue('error', 'missing-key', `"${entry.field}" is not defined in "${entry.scope || '/'}".`, {
          file: entry.file,
          line: entry.line,
          column: entry.column,
          hint: target
            ? `Add it to ${target}, or the editor will only ever show a placeholder.`
            : 'Add it to the content file for this scope, or the editor will only ever show a placeholder.',
        }),
      )
    }
  }

  // A field used inside a collection must exist in that collection's schema.
  for (const entry of manifest.entries) {
    if (entry.field === null || entry.collection === null) continue

    const collection = config.collections[entry.collection]
    if (!collection) {
      out.push(
        issue('error', 'unknown-collection', `Collection "${entry.collection}" is not declared in config.`, {
          file: entry.file,
          line: entry.line,
          column: entry.column,
        }),
      )
      continue
    }

    const root = parseFieldPath(entry.field)[0]!
    if (!(root in collection.fields)) {
      out.push(
        issue('error', 'unknown-collection-field', `"${entry.field}" is not a field of collection "${entry.collection}".`, {
          file: entry.file,
          line: entry.line,
          column: entry.column,
          hint: `Declared fields: ${Object.keys(collection.fields).join(', ')}`,
        }),
      )
    }
  }

  return out
}

/** YAML keys nothing in the codebase references. */
export function analyseDeadKeys(options: AnalyseOptions): Issue[] {
  const { manifest, store, config } = options

  // With any unresolvable usage present, absence of a reference proves nothing.
  const unresolved = manifest.entries.some(
    (entry) => entry.field !== null && entry.scope === null && entry.collection === null,
  )

  const referenced = new Set(
    manifest.entries.filter(isPageEntry).map((entry) => `${entry.scope}:${entry.field}`),
  )

  const out: Issue[] = []

  for (const locale of config.locales) {
    for (const scopeEntry of store.listScopes(locale)) {
      const content = safeRead(store, scopeEntry.scope, locale)
      if (!content) continue

      for (const path of collectFieldPaths(content.data)) {
        if (path === 'meta' || path.startsWith('meta.')) continue
        if (referenced.has(`${scopeEntry.scope}:${path}`)) continue

        out.push(
          issue(
            'warning',
            'dead-key',
            `"${path}" in ${store.toRepoPath(scopeEntry.path)} is not referenced anywhere.`,
            {
              file: store.toRepoPath(scopeEntry.path),
              hint: unresolved
                ? 'Some <Copy> usages have an unresolvable scope, so this may be a false positive.'
                : 'Remove it, or add a <Copy field="…" /> that reads it.',
            },
          ),
        )
      }
    }
  }

  return out
}

/** Naming, reserved words and both-file-form problems across the content tree. */
export function analyseContent(options: Omit<AnalyseOptions, 'manifest'>): Issue[] {
  const { store, config } = options
  const out: Issue[] = []

  for (const locale of config.locales) {
    for (const entry of store.listScopes(locale)) {
      const content = safeRead(store, entry.scope, locale)
      if (!content) continue

      out.push(
        ...validateContentKeys(content.data, {
          file: store.toRepoPath(entry.path),
          autoMetadata: config.autoMetadata,
        }),
      )
    }

    for (const name of Object.keys(config.collections)) {
      for (const item of store.listCollectionItems(name, locale)) {
        out.push(
          ...validateContentKeys(item.data, {
            file: store.toRepoPath(item.path),
            autoMetadata: config.autoMetadata,
          }),
        )
      }
    }
  }

  return out
}

/**
 * Root mode cannot represent a route segment whose name matches a locale — a
 * `/de` page that is not the German translation is unresolvable, because that
 * folder is already the German content.
 *
 * The collision is in the app router, not the content tree: a `content/de/`
 * folder in root mode *is* the German locale.
 */
export function analyseLocaleCollisions(options: AnalyseOptions): Issue[] {
  const { manifest, store, config } = options
  if (store.layout === 'foldered') return []

  const out: Issue[] = []
  const reported = new Set<string>()

  for (const entry of manifest.entries) {
    if (entry.scopeSource !== 'route' || entry.scope === null) continue

    const first = entry.scope.split('/')[0]
    if (!first || first === config.defaultLocale || !config.locales.includes(first)) continue
    if (reported.has(first)) continue
    reported.add(first)

    out.push(
      issue('error', 'locale-collision', `Route "/${entry.scope}" collides with the "${first}" locale.`, {
        file: entry.file,
        line: entry.line,
        column: entry.column,
        hint: 'In root mode a folder named after a locale is that locale\'s content, so this route is unresolvable. Run `copy-ink migrate --locale-folders`.',
      }),
    )
  }

  return out
}

export interface ParityIssue {
  readonly scope: string
  readonly field: string
  readonly presentIn: readonly string[]
  readonly missingIn: readonly string[]
}

/** Key-by-key comparison of every locale's content tree. */
export function analyseLocaleParity(options: Omit<AnalyseOptions, 'manifest'>): Issue[] {
  const { store, config } = options
  if (config.locales.length < 2) return []

  const out: Issue[] = []
  const byScope = new Map<string, Map<string, Set<string>>>()

  for (const locale of config.locales) {
    for (const entry of store.listScopes(locale)) {
      const content = safeRead(store, entry.scope, locale)
      if (!content) continue

      const fields = byScope.get(entry.scope) ?? new Map<string, Set<string>>()
      byScope.set(entry.scope, fields)

      for (const path of collectFieldPaths(content.data)) {
        const locales = fields.get(path) ?? new Set<string>()
        locales.add(locale)
        fields.set(path, locales)
      }
    }
  }

  for (const [scope, fields] of byScope) {
    for (const [field, locales] of fields) {
      const missing = config.locales.filter((locale) => !locales.has(locale))
      if (missing.length === 0) continue

      const severity = locales.has(config.defaultLocale) ? 'warning' : 'error'

      out.push(
        issue(severity, 'locale-parity', `"${field}" in "${scope || '/'}" is missing from: ${missing.join(', ')}.`, {
          hint:
            severity === 'error'
              ? `It is not present in the default locale (${config.defaultLocale}) either, so there is nothing to fall back to.`
              : `Falls back to ${config.defaultLocale} at runtime.`,
        }),
      )
    }
  }

  for (const name of Object.keys(config.collections)) {
    const slugsByLocale = new Map<string, Set<string>>()

    for (const locale of config.locales) {
      slugsByLocale.set(
        locale,
        new Set(store.listCollectionItems(name, locale).map((item) => item.slug)),
      )
    }

    const all = new Set([...slugsByLocale.values()].flatMap((set) => [...set]))

    for (const slug of all) {
      const missing = config.locales.filter((locale) => !slugsByLocale.get(locale)?.has(slug))
      if (missing.length === 0) continue

      out.push(
        issue('warning', 'collection-slug-parity', `"${name}/${slug}" is missing from: ${missing.join(', ')}.`, {
          hint: 'The slug is the route, so it should match across locales.',
        }),
      )
    }
  }

  return out
}
