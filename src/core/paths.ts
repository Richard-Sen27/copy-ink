import { CopyInkError } from './errors.js'
import type { ContentFs } from './fs.js'

export type LocaleLayout = 'root' | 'foldered'

/** The two file forms a page's content may take. */
export type ContentFileForm = 'flat' | 'nested'

export interface ResolvedContentFile {
  readonly path: string
  readonly form: ContentFileForm
}

export const CONTENT_EXTENSIONS = ['.yml', '.yaml'] as const
/** copy-ink reads both extensions but only ever writes this one. */
export const WRITE_EXTENSION = '.yml'

export const INDEX_BASENAME = '_index'
export const GLOBAL_SCOPE = '_global'

export function joinPath(...parts: string[]): string {
  return parts.filter((p) => p !== '').join('/')
}

/** Strips App Router group segments, which never appear in a URL. */
export function stripRouteGroups(segments: readonly string[]): string[] {
  return segments.filter((s) => !(s.startsWith('(') && s.endsWith(')')))
}

/**
 * Normalises a `scope` prop into the canonical form used everywhere else:
 * no leading or trailing slash, no empty segments, no traversal.
 */
export function normaliseScope(scope: string | undefined | null): string {
  if (scope === undefined || scope === null) return ''

  const trimmed = String(scope).trim().replace(/^\/+|\/+$/g, '')
  if (trimmed === '' || trimmed === '.') return ''

  const segments = trimmed.split('/')
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new CopyInkError('INVALID_SCOPE', `Scope "${scope}" contains an invalid segment.`, {
        scope,
      })
    }
  }

  return segments.join('/')
}

/**
 * Guards a repository-relative path that was built partly from client input.
 *
 * A publish request is assembled in the browser, and a signed-in client is
 * trusted with content — not with the repository. Anything that escapes the
 * tree, or that a filesystem might read as absolute, is refused here rather
 * than left to whichever backend happens to receive it.
 */
export function isSafeRepoPath(path: string): boolean {
  if (path === '' || path.startsWith('/')) return false

  // A backslash is a separator on Windows, and a NUL truncates the path in
  // any syscall that takes a C string.
  if (path.includes('\\') || path.includes('\u0000')) return false

  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..')
}

/** Any file at the content root that marks the project as being in root mode. */
function hasRootLevelContent(fs: ContentFs, contentRoot: string): boolean {
  for (const entry of fs.readdir(contentRoot)) {
    if (CONTENT_EXTENSIONS.some((ext) => entry.endsWith(ext))) return true
    if (entry === '_collections' && fs.isDirectory(joinPath(contentRoot, entry))) return true
  }
  return false
}

/**
 * Foldered mode is detected by the presence of a folder named `defaultLocale`
 * at the content root — never configured. Content at the root *and* a
 * default-locale folder is ambiguous and refuses to resolve silently.
 */
export function detectLocaleLayout(
  fs: ContentFs,
  contentRoot: string,
  defaultLocale: string,
): LocaleLayout {
  const defaultLocaleDir = joinPath(contentRoot, defaultLocale)
  const folderedCandidate = fs.isDirectory(defaultLocaleDir)

  if (!folderedCandidate) return 'root'

  if (hasRootLevelContent(fs, contentRoot)) {
    throw new CopyInkError(
      'AMBIGUOUS_LOCALE_LAYOUT',
      `Content exists both at "${contentRoot}" and in "${defaultLocaleDir}".`,
      { contentRoot, defaultLocale },
    )
  }

  return 'foldered'
}

/** Directory holding one locale's content tree. */
export function localeRoot(
  contentRoot: string,
  layout: LocaleLayout,
  locale: string,
  defaultLocale: string,
): string {
  if (layout === 'foldered') return joinPath(contentRoot, locale)
  return locale === defaultLocale ? contentRoot : joinPath(contentRoot, locale)
}

interface Candidate {
  readonly path: string
  readonly form: ContentFileForm
}

/** Every path a scope's content could legally live at, in resolution order. */
export function contentFileCandidates(localeRootDir: string, scope: string): Candidate[] {
  const normalised = normaliseScope(scope)

  if (normalised === '') {
    return CONTENT_EXTENSIONS.map((ext) => ({
      path: joinPath(localeRootDir, `${INDEX_BASENAME}${ext}`),
      form: 'nested' as const,
    }))
  }

  if (normalised === GLOBAL_SCOPE) {
    return CONTENT_EXTENSIONS.map((ext) => ({
      path: joinPath(localeRootDir, `${GLOBAL_SCOPE}${ext}`),
      form: 'flat' as const,
    }))
  }

  return [
    ...CONTENT_EXTENSIONS.map((ext) => ({
      path: joinPath(localeRootDir, `${normalised}${ext}`),
      form: 'flat' as const,
    })),
    ...CONTENT_EXTENSIONS.map((ext) => ({
      path: joinPath(localeRootDir, normalised, `${INDEX_BASENAME}${ext}`),
      form: 'nested' as const,
    })),
  ]
}

/**
 * Resolves a scope to its file. Both `about.yml` and `about/_index.yml`
 * existing — or both extensions for one form — is a build-time error rather
 * than a silent preference.
 */
export function resolveContentFile(
  fs: ContentFs,
  localeRootDir: string,
  scope: string,
): ResolvedContentFile | null {
  const present = contentFileCandidates(localeRootDir, scope).filter((c) => fs.exists(c.path))

  if (present.length === 0) return null

  if (present.length > 1) {
    const forms = new Set(present.map((c) => c.form))
    throw new CopyInkError(
      'AMBIGUOUS_CONTENT_FILE',
      forms.size > 1
        ? `Scope "${scope}" resolves to both a flat and a nested file: ${present.map((c) => c.path).join(' and ')}.`
        : `Scope "${scope}" has both a .yml and a .yaml file: ${present.map((c) => c.path).join(' and ')}.`,
      { scope, paths: present.map((c) => c.path) },
    )
  }

  return present[0]!
}

/** Where a write for this scope should land, preferring an existing file. */
export function contentWritePath(
  fs: ContentFs,
  localeRootDir: string,
  scope: string,
): string {
  const existing = resolveContentFile(fs, localeRootDir, scope)
  if (existing) return existing.path

  const normalised = normaliseScope(scope)
  if (normalised === '') return joinPath(localeRootDir, `${INDEX_BASENAME}${WRITE_EXTENSION}`)
  if (normalised === GLOBAL_SCOPE) return joinPath(localeRootDir, `${GLOBAL_SCOPE}${WRITE_EXTENSION}`)

  // A folder already standing in for this scope means the nested form is intended.
  if (fs.isDirectory(joinPath(localeRootDir, normalised))) {
    return joinPath(localeRootDir, normalised, `${INDEX_BASENAME}${WRITE_EXTENSION}`)
  }

  return joinPath(localeRootDir, `${normalised}${WRITE_EXTENSION}`)
}

export interface RouteResolution {
  readonly scope: string
  readonly locale: string
}

/**
 * A URL carries `/über-uns` percent-encoded; the content file does not. A
 * segment that decodes to something with path meaning is left as it came.
 */
function decodeSegment(segment: string): string {
  try {
    const decoded = decodeURIComponent(segment)
    return /[/\\\u0000]/.test(decoded) || decoded === '.' || decoded === '..' ? segment : decoded
  } catch {
    return segment
  }
}

/**
 * Maps a URL pathname to a scope and locale. The pathname is supplied by
 * copy-ink's middleware, never inferred from `usePathname()`.
 */
export function routeToScope(
  pathname: string,
  options: {
    readonly locales: readonly string[]
    readonly defaultLocale: string
  },
): RouteResolution {
  const withoutQuery = pathname.split(/[?#]/)[0] ?? ''
  const segments = stripRouteGroups(
    withoutQuery.split('/').filter((s) => s !== '').map(decodeSegment),
  )

  const first = segments[0]
  if (first !== undefined && options.locales.includes(first)) {
    return { locale: first, scope: segments.slice(1).join('/') }
  }

  return { locale: options.defaultLocale, scope: segments.join('/') }
}

/**
 * Public-relative directory mirroring a scope's content location, e.g.
 * `content/de/about`. Images live here and nowhere else.
 */
export function mirrorDir(
  scope: string,
  locale: string,
  options: {
    readonly imageMirror: string
    readonly layout: LocaleLayout
    readonly defaultLocale: string
  },
): string {
  const localePart =
    options.layout === 'foldered' || locale !== options.defaultLocale ? locale : ''
  return joinPath(options.imageMirror, localePart, normaliseScope(scope))
}

/** Absolute-from-site-root URL for a file inside a scope's image mirror. */
export function mirrorUrl(dir: string, filename: string): string {
  return `/${joinPath(dir, filename)}`
}

/** Scope string addressing one collection item. */
export function collectionItemScope(collectionPath: string, slug: string): string {
  return normaliseScope(joinPath(collectionPath, slug))
}

export interface ScopeEntry {
  readonly scope: string
  readonly path: string
  readonly form: ContentFileForm
}

/**
 * Walks a locale's content tree and lists every addressable page scope.
 * Collection directories are skipped — they are addressed by item, not route.
 *
 * `skipDirs` are paths from the locale root, not names: a `/shipping/de` page
 * has nothing to do with the German locale.
 */
export function listScopes(
  fs: ContentFs,
  localeRootDir: string,
  options: { readonly skipDirs?: readonly string[] } = {},
): ScopeEntry[] {
  const skip = new Set(options.skipDirs ?? ['_collections'])
  const out: ScopeEntry[] = []

  const walk = (dir: string, prefix: string): void => {
    for (const entry of fs.readdir(dir).sort()) {
      const full = joinPath(dir, entry)

      if (fs.isDirectory(full)) {
        const relative = joinPath(prefix, entry)
        if (skip.has(relative)) continue
        walk(full, relative)
        continue
      }

      const ext = CONTENT_EXTENSIONS.find((e) => entry.endsWith(e))
      if (!ext) continue

      const base = entry.slice(0, -ext.length)
      if (base === INDEX_BASENAME) {
        out.push({ scope: prefix, path: full, form: 'nested' })
      } else {
        out.push({ scope: joinPath(prefix, base), path: full, form: 'flat' })
      }
    }
  }

  if (fs.isDirectory(localeRootDir)) walk(localeRootDir, '')

  return out.sort((a, b) => a.scope.localeCompare(b.scope))
}
