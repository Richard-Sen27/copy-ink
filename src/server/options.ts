import type { FieldSchema, SelectOption } from '../config/index.js'
import { CopyInkError } from '../core/errors.js'
import { itemSchemaOf, optionsOf } from '../core/fields.js'
import { normaliseScope } from '../core/paths.js'
import type { KnownCollection, KnownField, KnownLocale, KnownScope } from '../types/registry.js'
import { resolveLocale } from './route-context.js'
import { getRuntime } from './runtime.js'

export interface GetOptionsRequest {
  /** The collection the field belongs to; or name a `scope`. */
  readonly collection?: KnownCollection
  readonly scope?: KnownScope
  /** `kind`, or `dates.level` for a field of a list's entries. */
  readonly field: KnownField
  readonly locale?: KnownLocale
}

export interface OptionReader {
  /** Every option, in config order, labelled in the requested language. */
  readonly options: readonly SelectOption[]
  /**
   * What the page calls a stored value. Several values are joined with commas,
   * and one the config no longer lists is returned as it is. Fits `format`.
   */
  label(value: unknown): string
}

function schemaAt(fields: Readonly<Record<string, FieldSchema>>, path: string): FieldSchema | null {
  if (Object.hasOwn(fields, path)) return fields[path]!

  for (const [name, schema] of Object.entries(fields)) {
    if (schema.type !== 'list' || !path.startsWith(`${name}.`)) continue
    const item = itemSchemaOf(schema)
    if (item.kind === 'group') return schemaAt(item.fields, path.slice(name.length + 1))
  }
  return null
}

/** The options of a select field, for showing a stored value the way an editor sees it. */
export async function getOptions(request: GetOptionsRequest): Promise<OptionReader> {
  const runtime = getRuntime()
  const { config, store } = runtime

  const scope = normaliseScope(request.scope)
  const fields = request.collection
    ? store.collection(request.collection).fields
    : Object.hasOwn(config.pages, scope)
      ? config.pages[scope]!.fields
      : {}

  let schema = schemaAt(fields, request.field)
  if (schema?.type === 'list' && !('fields' in schema.of)) schema = schema.of

  if (schema?.type !== 'select') {
    throw new CopyInkError(
      'INVALID_FIELD_PATH',
      `"${request.field}" is not declared as a select field of ${request.collection ? `collection "${request.collection}"` : `page "${scope || '/'}"`}.`,
      { field: request.field },
    )
  }

  const options = optionsOf(schema, await resolveLocale(runtime, request.locale))
  const labels = new Map(options.map((option) => [option.value, option.label]))
  const label = (value: unknown): string => {
    if (Array.isArray(value)) return value.map(label).filter(Boolean).join(', ')
    const text = value === undefined || value === null ? '' : String(value)
    return labels.get(text) ?? text
  }

  return { options, label }
}
