import { issue, type Issue } from './errors.js'

/** Reserved at the top level of every content file, regardless of `autoMetadata`. */
export const RESERVED_ROOT_KEYS = new Set(['meta'])

/**
 * What a `meta:` block may hold: the parts of Next's `Metadata` that can be
 * written in YAML. `getMetadata` reads exactly this list and `check` accepts
 * exactly this list, so the two cannot disagree about what a key means.
 */
export const META_KEYS = [
  'title', 'description', 'keywords', 'applicationName', 'authors', 'creator', 'publisher',
  'category', 'classification', 'referrer', 'robots', 'alternates', 'openGraph', 'twitter',
  'facebook', 'pinterest', 'icons', 'manifest', 'verification', 'appleWebApp', 'appLinks',
  'itunes', 'formatDetection', 'abstract', 'archives', 'assets', 'bookmarks', 'generator', 'other',
] as const

const KNOWN_META_KEYS = new Set<string>(META_KEYS)

/** Underscore-prefixed keys copy-ink assigns meaning to inside a mapping. */
export const KNOWN_UNDERSCORE_KEYS = new Set(['_type', '_draft', '_order', '_locked'])

const CAMEL_CASE = /^[a-z][a-zA-Z0-9]*$/

export function isCamelCaseKey(key: string): boolean {
  return CAMEL_CASE.test(key)
}

export function isReservedKey(key: string): boolean {
  return key.startsWith('_') || RESERVED_ROOT_KEYS.has(key)
}

function joinPath(path: readonly string[], key: string): string {
  return [...path, key].join('.')
}

interface ValidateOptions {
  /** File the data came from, attached to every issue for CLI output. */
  readonly file?: string
  /**
   * `autoMetadata` being on means `meta` is metadata, so anything else kept
   * under it is a conflict.
   */
  readonly autoMetadata?: boolean
}

function metaConflicts(meta: unknown, file: string | undefined): Issue[] {
  if (meta === null) return []

  const hint = `With autoMetadata on, \`meta\` holds page metadata: ${META_KEYS.join(', ')}.`

  if (typeof meta !== 'object' || Array.isArray(meta)) {
    return [issue('error', 'meta-conflict', '"meta" is not a mapping of page metadata.', { file, hint })]
  }

  return Object.keys(meta)
    .filter((key) => !KNOWN_META_KEYS.has(key))
    .map((key) => issue('error', 'meta-conflict', `"meta.${key}" is not page metadata.`, { file, hint }))
}

/**
 * Walks a parsed content tree and reports naming violations: non-camelCase
 * keys, dots in keys, unknown underscore keys, and reserved-name misuse.
 */
export function validateContentKeys(
  data: unknown,
  options: ValidateOptions = {},
  path: readonly string[] = [],
): Issue[] {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return []

  const out: Issue[] = []
  const record = data as Record<string, unknown>
  const atRoot = path.length === 0

  for (const [key, value] of Object.entries(record)) {
    const where = joinPath(path, key)

    if (key.startsWith('_')) {
      if (!KNOWN_UNDERSCORE_KEYS.has(key)) {
        out.push(
          issue('error', 'unknown-underscore-key', `"${where}" uses the reserved "_" prefix.`, {
            file: options.file,
            hint: `Reserved underscore keys are: ${[...KNOWN_UNDERSCORE_KEYS].join(', ')}.`,
          }),
        )
      }
      continue
    }

    if (key.includes('.')) {
      out.push(
        issue('error', 'dot-in-key', `"${where}" contains ".", which is the path separator.`, {
          file: options.file,
          hint: 'Nest the value instead of putting a dot in the key.',
        }),
      )
    } else if (!isCamelCaseKey(key)) {
      out.push(
        issue('error', 'not-camel-case', `"${where}" is not camelCase.`, {
          file: options.file,
        }),
      )
    }

    if (atRoot && key === 'meta') {
      if (options.autoMetadata) out.push(...metaConflicts(value, options.file))
      // `meta` is reserved but legal; its children are metadata, not copy keys.
      continue
    }

    out.push(...validateContentKeys(value, options, [...path, key]))
  }

  return out
}
