import { issue, type Issue } from './errors.js'

/** Reserved at the top level of every content file, regardless of `autoMetadata`. */
export const RESERVED_ROOT_KEYS = new Set(['meta'])

/** Underscore-prefixed keys copy-ink assigns meaning to inside a mapping. */
export const KNOWN_UNDERSCORE_KEYS = new Set(['_type', '_draft', '_order', '_locked'])

/** Reserved names in the content tree that can never be a route segment. */
export const RESERVED_SEGMENTS = new Set(['_index', '_global', '_collections'])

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
   * `autoMetadata` being on turns a dev-authored `meta` field from a reserved
   * key into an outright conflict.
   */
  readonly autoMetadata?: boolean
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
      if (options.autoMetadata) {
        out.push(
          issue('error', 'meta-conflict', `"meta" is consumed by autoMetadata in ${options.file ?? 'this file'}.`, {
            file: options.file,
            hint: 'With autoMetadata on, `meta` must hold title/description — not your own data.',
          }),
        )
      }
      // `meta` is reserved but legal; its children are metadata, not copy keys.
      continue
    }

    out.push(...validateContentKeys(value, options, [...path, key]))
  }

  return out
}
