/**
 * Every error copy-ink raises carries a stable machine-readable code so hosts
 * can branch on failures without string-matching messages.
 */
export type CopyInkErrorCode =
  | 'CONFIG_INVALID'
  | 'NOT_SET_UP'
  | 'AMBIGUOUS_CONTENT_FILE'
  | 'AMBIGUOUS_LOCALE_LAYOUT'
  | 'INVALID_SCOPE'
  | 'SCOPE_NOT_PASSED'
  | 'INVALID_FIELD_PATH'
  | 'MISSING_FIELD'
  | 'UNKNOWN_LOCALE'
  | 'UNKNOWN_COLLECTION'
  | 'UNKNOWN_ITEM'
  | 'DUPLICATE_SLUG'
  | 'INVALID_SLUG'
  | 'INVALID_CHANGE'
  | 'UNSAFE_PATH'
  | 'FIELD_LOCKED'
  | 'NOT_AUTHENTICATED'
  | 'NOT_AUTHORISED'
  | 'STALE_BASE'
  | 'BACKEND_ERROR'
  | 'UPLOAD_REJECTED'
  | 'YAML_INVALID'
  | 'INVALID_VALUE'

export class CopyInkError extends Error {
  readonly code: CopyInkErrorCode
  readonly details: Readonly<Record<string, unknown>>

  constructor(code: CopyInkErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message)
    this.name = 'CopyInkError'
    this.code = code
    this.details = details
  }
}

export function isCopyInkError(value: unknown): value is CopyInkError {
  return value instanceof CopyInkError
}

/** Severity of a lint/validation finding. `error` fails CI, `warning` does not. */
export type IssueSeverity = 'error' | 'warning'

export interface Issue {
  readonly severity: IssueSeverity
  readonly code: string
  readonly message: string
  /** Repo-relative file the issue was found in, when known. */
  readonly file?: string
  readonly line?: number
  readonly column?: number
  /** Actionable next step, shown verbatim by the CLI. */
  readonly hint?: string
}

export function issue(
  severity: IssueSeverity,
  code: string,
  message: string,
  extra: Omit<Issue, 'severity' | 'code' | 'message'> = {},
): Issue {
  return { severity, code, message, ...extra }
}

export function hasErrors(issues: readonly Issue[]): boolean {
  return issues.some((i) => i.severity === 'error')
}
