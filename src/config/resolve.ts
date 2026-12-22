import { CopyInkError, hasErrors, issue, type Issue } from '../core/errors.js'
import { isReservedKey, labelFor } from '../core/fields.js'
import { GLOBAL_SCOPE, normaliseScope } from '../core/paths.js'
import type {
  BackendConfig,
  CollectionSchema,
  CopyInkConfig,
  FieldSchema,
  LocaleFallback,
  MissingFieldBehaviour,
  OrderBy,
  PageSchema,
  PublishStrategy,
} from './index.js'

export interface ResolvedCollection {
  readonly name: string
  readonly label: string
  readonly path: string
  readonly slugFrom: string
  /** Explicit item route; null leaves it to the manifest. */
  readonly route: string | null
  readonly orderBy: OrderBy | null
  readonly fields: Readonly<Record<string, FieldSchema>>
}

export interface ResolvedPage {
  /** Null leaves the name to whoever displays it. */
  readonly label: string | null
  readonly fields: Readonly<Record<string, FieldSchema>>
}

export interface ResolvedConfig {
  readonly contentDir: string
  readonly publicDir: string
  /** Directory under `publicDir` mirroring the content tree for images. */
  readonly imageMirror: string
  readonly defaultLocale: string
  readonly locales: readonly string[]
  readonly autoMetadata: boolean
  readonly missingField: MissingFieldBehaviour
  readonly localeFallback: LocaleFallback
  readonly images: {
    readonly allowedHosts: readonly string[]
    readonly maxUploadBytes: number
  }
  readonly auth: {
    readonly provider: 'github'
    readonly allowlist: readonly string[]
  }
  readonly backend: {
    readonly type: 'github' | 'local'
    readonly repo: string | null
    readonly branch: string
    readonly strategy: PublishStrategy
  }
  readonly collections: Readonly<Record<string, ResolvedCollection>>
  /** Keyed by normalised scope. */
  readonly pages: Readonly<Record<string, ResolvedPage>>
  /** Without a trailing slash; null leaves it to the environment or the request. */
  readonly siteUrl: string | null
  readonly apiPath: string
  readonly adminPath: string
}

const DEFAULT_MAX_UPLOAD_BYTES = 8 * 1024 * 1024

/** Keys that may never be used as a content field name. */
const RESERVED_FIELD_NAMES = new Set(['meta'])

const CAMEL_CASE = /^[a-z][a-zA-Z0-9]*$/
const HOSTNAME = /^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i
const REPO_SLUG = /^[\w.-]+\/[\w.-]+$/

function normaliseDir(value: string): string {
  return value.replace(/^\.\//, '').replace(/^\/+|\/+$/g, '')
}

function normalisePath(value: string): string {
  const trimmed = value.replace(/\/+$/g, '')
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
}

function validateFields(
  collectionName: string,
  fields: Record<string, FieldSchema> | undefined,
  out: Issue[],
): void {
  if (!fields || Object.keys(fields).length === 0) {
    out.push(
      issue('error', 'collection-no-fields', `Collection "${collectionName}" declares no fields.`, {
        hint: 'Add at least one field so the editor knows what to render.',
      }),
    )
    return
  }

  for (const [key, field] of Object.entries(fields)) {
    const where = `${collectionName}.${key}`

    if (key.startsWith('_')) {
      out.push(
        issue('error', 'reserved-prefix', `Field "${where}" starts with "_", a reserved prefix.`, {
          hint: 'Keys beginning with "_" are reserved for _type, _draft, _order and _locked.',
        }),
      )
    } else if (RESERVED_FIELD_NAMES.has(key)) {
      out.push(
        issue('error', 'reserved-key', `Field "${where}" uses the reserved key "${key}".`, {
          hint: '"meta" is reserved unconditionally so enabling autoMetadata later cannot break content.',
        }),
      )
    } else if (key.includes('.')) {
      out.push(
        issue('error', 'invalid-key', `Field "${where}" contains ".", the path separator.`, {
          hint: 'Rename the field; dots may only separate path segments.',
        }),
      )
    } else if (!CAMEL_CASE.test(key)) {
      out.push(
        issue('error', 'not-camel-case', `Field "${where}" is not camelCase.`, {
          hint: 'copy-ink enforces camelCase field keys.',
        }),
      )
    }

    validateFieldType(where, field, out)
  }
}

/** Checks what the type itself needs, whatever the field is called and wherever it sits. */
function validateFieldType(where: string, field: FieldSchema, out: Issue[]): void {
  if (field.type === 'select' && (!field.options || field.options.length === 0)) {
    out.push(
      issue('error', 'select-no-options', `Select field "${where}" has no options.`, {
        hint: 'Add an `options` array of strings or { label, value } objects.',
      }),
    )
  }

  if (field.type !== 'list') return

  if (field.min !== undefined && field.max !== undefined && field.min > field.max) {
    out.push(issue('error', 'list-range', `List field "${where}" has a min above its max.`))
  }

  if (!field.of) {
    out.push(
      issue('error', 'list-no-items', `List field "${where}" does not say what it holds.`, {
        hint: "Set `of` to a field such as { type: 'text' }, or to { fields: { … } }.",
      }),
    )
    return
  }

  if (!('fields' in field.of)) {
    if ((field.of as FieldSchema).type === 'list') {
      out.push(
        issue('error', 'list-nested', `List field "${where}" holds another list directly.`, {
          hint: 'Give each entry named fields instead: { fields: { items: { type: "list", … } } }.',
        }),
      )
      return
    }
    validateFieldType(where, field.of, out)
    return
  }

  validateFields(where, field.of.fields, out)

  for (const [key, entry] of Object.entries(field.of.fields)) {
    if (entry.editable === false) {
      out.push(
        issue('error', 'list-locked-entry', `"${where}.${key}" cannot be locked on its own.`, {
          hint: 'Entries can be added and removed, so set `editable: false` on the list itself.',
        }),
      )
    }
  }
}

/** A label for a language the site does not have is most likely a typo in its name. */
function validateLabels(
  where: string,
  fields: Readonly<Record<string, FieldSchema>> | undefined,
  locales: ReadonlySet<string>,
  out: Issue[],
): void {
  for (const [key, declared] of Object.entries(fields ?? {})) {
    const path = `${where}.${key}`
    let field: FieldSchema = declared

    if (field.type === 'list') {
      if (field.of && 'fields' in field.of) {
        validateLabels(path, field.of.fields, locales, out)
        continue
      }
      if (!field.of) continue
      field = field.of
    }
    if (field.type !== 'select') continue

    const known = (field.options ?? []).flatMap((option) =>
      typeof option === 'string' ? [] : Object.keys(option.labels ?? {}),
    )
    for (const locale of new Set(known)) {
      if (locales.has(locale)) continue
      out.push(
        issue('error', 'select-label-locale', `"${path}" has labels for "${locale}", which is not in locales.`, {
          hint: `Locales: ${[...locales].join(', ')}`,
        }),
      )
    }
  }
}

function validatePage(scope: string, page: PageSchema, out: Issue[]): void {
  const name = scope === '' ? '/' : scope

  try {
    const normalised = normaliseScope(scope)
    if (normalised !== GLOBAL_SCOPE && normalised.split('/').some((segment) => segment.startsWith('_'))) {
      out.push(
        issue('error', 'page-scope', `pages["${name}"] is not a page.`, {
          hint: 'Use a page path such as "about", "" for the home page, or "_global".',
        }),
      )
    }
  } catch {
    out.push(issue('error', 'page-scope', `pages["${name}"] is not a valid page path.`))
  }

  for (const [path, field] of Object.entries(page.fields ?? {})) {
    const where = `${name}: ${path}`

    if (path.split('.').some((segment) => segment === '' || isReservedKey(segment))) {
      out.push(
        issue('error', 'page-field', `Page field "${where}" is not a usable field path.`, {
          hint: 'Use a dot path such as "hero.title"; segments may not be empty or start with "_".',
        }),
      )
    }

    validateFieldType(where, field, out)
  }
}

/** The address with any trailing slash gone, or null when it is not an http(s) URL. */
export function parseSiteUrl(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
  } catch {
    return null
  }
}

function validateCollection(name: string, collection: CollectionSchema, out: Issue[]): void {
  if (!name.startsWith('_') && !CAMEL_CASE.test(name)) {
    out.push(
      issue('error', 'collection-name', `Collection name "${name}" is not camelCase.`, {
        hint: 'Collection names become route-visible identifiers; keep them camelCase.',
      }),
    )
  }

  if (!collection.path || collection.path.trim() === '') {
    out.push(issue('error', 'collection-path', `Collection "${name}" has no path.`))
  } else {
    const normalised = normaliseDir(collection.path)
    if (normalised.split('/').includes('..')) {
      out.push(
        issue('error', 'collection-path-escape', `Collection "${name}" path escapes the content root.`, {
          hint: 'Use a path relative to the content directory, e.g. "_collections/posts".',
        }),
      )
    }
  }

  validateFields(name, collection.fields, out)

  const fieldKeys = new Set(Object.keys(collection.fields ?? {}))

  if (!collection.slugFrom) {
    out.push(issue('error', 'collection-slug-from', `Collection "${name}" has no slugFrom.`))
  } else if (!fieldKeys.has(collection.slugFrom)) {
    out.push(
      issue('error', 'collection-slug-from', `Collection "${name}" slugFrom "${collection.slugFrom}" is not a declared field.`, {
        hint: `Declared fields: ${[...fieldKeys].join(', ') || '(none)'}`,
      }),
    )
  }

  if (collection.route !== undefined) {
    const segments = collection.route.split('/')
    const dynamic = segments.filter((segment) => segment.startsWith('[') && segment.endsWith(']'))

    if (!collection.route.startsWith('/')) {
      out.push(
        issue('error', 'collection-route', `Collection "${name}" route "${collection.route}" must start with "/".`),
      )
    } else if (dynamic.length !== 1) {
      out.push(
        issue('error', 'collection-route', `Collection "${name}" route "${collection.route}" needs exactly one dynamic segment.`, {
          hint: 'It addresses one item, so it looks like "/blog/[slug]".',
        }),
      )
    }
  }

  if (collection.orderBy && !fieldKeys.has(collection.orderBy.field)) {
    out.push(
      issue('error', 'collection-order-by', `Collection "${name}" orderBy field "${collection.orderBy.field}" is not a declared field.`),
    )
  }
}

function validateBackend(backend: BackendConfig | undefined, out: Issue[]): void {
  if (!backend) return

  if (backend.type === 'github' && !backend.repo) {
    out.push(
      issue('error', 'backend-repo', 'GitHub backend requires `backend.repo`.', {
        hint: 'Set it to "owner/repo".',
      }),
    )
  }

  if (backend.repo && !REPO_SLUG.test(backend.repo)) {
    out.push(
      issue('error', 'backend-repo', `backend.repo "${backend.repo}" is not in "owner/repo" form.`),
    )
  }

  if (backend.strategy && backend.strategy !== 'direct') {
    out.push(
      issue('error', 'backend-strategy', `backend.strategy "${backend.strategy}" is not supported in v1.`, {
        hint: 'v1 supports "direct" only. Branch/PR publishing lands in v2.',
      }),
    )
  }
}

/** Collects every problem with a config without throwing. */
export function validateConfig(config: CopyInkConfig): Issue[] {
  const out: Issue[] = []

  const defaultLocale = config.defaultLocale ?? 'en'
  const locales = config.locales ?? [defaultLocale]

  if (locales.length === 0) {
    out.push(issue('error', 'locales-empty', '`locales` must list at least one locale.'))
  }

  const seen = new Set<string>()
  for (const locale of locales) {
    if (seen.has(locale)) {
      out.push(issue('error', 'locale-duplicate', `Locale "${locale}" is listed more than once.`))
    }
    seen.add(locale)
    if (locale.includes('/')) {
      out.push(issue('error', 'locale-invalid', `Locale "${locale}" may not contain "/".`))
    }
  }

  if (!seen.has(defaultLocale)) {
    out.push(
      issue('error', 'default-locale', `defaultLocale "${defaultLocale}" is not present in \`locales\`.`, {
        hint: `Add it to locales, or change defaultLocale to one of: ${locales.join(', ')}`,
      }),
    )
  }

  for (const host of config.images?.allowedHosts ?? []) {
    if (!HOSTNAME.test(host)) {
      out.push(
        issue('error', 'image-host', `images.allowedHosts entry "${host}" is not a bare hostname.`, {
          hint: 'Use "cdn.example.com" — no protocol, port or path. A leading "*." matches one subdomain level.',
        }),
      )
    }
  }

  if (config.auth && config.auth.allowlist.length === 0) {
    out.push(
      issue('warning', 'auth-allowlist-empty', 'auth.allowlist is empty — nobody can edit.', {
        hint: 'Add the client’s GitHub login or email address.',
      }),
    )
  }

  validateBackend(config.backend, out)

  for (const [name, collection] of Object.entries(config.collections ?? {})) {
    validateCollection(name, collection, out)
    validateLabels(name, collection.fields, seen, out)
  }

  for (const [scope, page] of Object.entries(config.pages ?? {})) {
    validatePage(scope, page, out)
    validateLabels(scope === '' ? '/' : scope, page.fields, seen, out)
  }

  if (config.siteUrl !== undefined && parseSiteUrl(config.siteUrl) === null) {
    out.push(
      issue('error', 'site-url', `siteUrl "${config.siteUrl}" is not a full address.`, {
        hint: 'Include the protocol, e.g. "https://example.com".',
      }),
    )
  }

  return out
}

/**
 * Applies defaults and validates. Throws `CopyInkError('CONFIG_INVALID')` when
 * any error-severity issue is present; warnings are returned on the result so
 * the CLI can surface them.
 */
export function resolveConfig(config: CopyInkConfig): {
  config: ResolvedConfig
  warnings: Issue[]
} {
  const issues = validateConfig(config)
  if (hasErrors(issues)) {
    const errors = issues.filter((i) => i.severity === 'error')
    throw new CopyInkError(
      'CONFIG_INVALID',
      `copy-ink.config is invalid:\n${errors.map((e) => `  • ${e.message}`).join('\n')}`,
      { issues: errors },
    )
  }

  const defaultLocale = config.defaultLocale ?? 'en'
  const collections: Record<string, ResolvedCollection> = {}

  for (const [name, collection] of Object.entries(config.collections ?? {})) {
    collections[name] = {
      name,
      label: collection.label ?? labelFor(name),
      path: normaliseDir(collection.path),
      slugFrom: collection.slugFrom,
      route: collection.route ?? null,
      orderBy: collection.orderBy ?? null,
      fields: { ...collection.fields },
    }
  }

  const pages: Record<string, ResolvedPage> = {}

  for (const [scope, page] of Object.entries(config.pages ?? {})) {
    pages[normaliseScope(scope)] = { label: page.label ?? null, fields: { ...page.fields } }
  }

  return {
    config: {
      contentDir: normaliseDir(config.contentDir ?? 'content'),
      publicDir: normaliseDir(config.publicDir ?? 'public'),
      imageMirror: 'content',
      defaultLocale,
      locales: config.locales ?? [defaultLocale],
      autoMetadata: config.autoMetadata ?? false,
      missingField: config.missingField ?? 'empty',
      localeFallback: config.localeFallback ?? 'default',
      images: {
        allowedHosts: config.images?.allowedHosts ?? [],
        maxUploadBytes: config.images?.maxUploadBytes ?? DEFAULT_MAX_UPLOAD_BYTES,
      },
      auth: {
        provider: config.auth?.provider ?? 'github',
        allowlist: config.auth?.allowlist ?? [],
      },
      backend: {
        type: config.backend?.type ?? 'github',
        repo: config.backend?.repo ?? null,
        branch: config.backend?.branch ?? 'main',
        strategy: config.backend?.strategy ?? 'direct',
      },
      collections,
      pages,
      siteUrl: config.siteUrl === undefined ? null : parseSiteUrl(config.siteUrl),
      apiPath: normalisePath(config.apiPath ?? '/api/copy-ink'),
      adminPath: normalisePath(config.adminPath ?? '/admin'),
    },
    warnings: issues.filter((i) => i.severity === 'warning'),
  }
}
