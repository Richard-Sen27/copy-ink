import type { FieldSchema } from '../../config/index.js'
import { inferSchema, labelFor } from '../../core/fields.js'
import { scopeHref } from '../../core/links.js'
import { GLOBAL_SCOPE } from '../../core/paths.js'
import type { Change, EditorCollection, StudioIndex } from '../types.js'
import type { FieldInfo } from './session.js'
import { words } from './words.js'

export interface ChangeDescription {
  /** The page or item, in the words the site's owner uses. */
  readonly place: string
  /** The collection an item belongs to, e.g. "Blog posts". */
  readonly group: string | null
  /** What about it changes: a field's name, or what happens to the item. */
  readonly what: string
  /** Set on a site with several languages. */
  readonly language: string | null
  /** Where visitors see it; null when it has no page of its own (yet). */
  readonly href: string | null
  readonly schema: FieldSchema | null
}

export function languageName(locale: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(locale) ?? locale
  } catch {
    return locale
  }
}

export function pageName(scope: string, index: StudioIndex | null): string {
  const label = index?.pages.find((page) => page.scope === scope)?.label
  if (label) return label
  if (scope === '') return 'Home page'
  if (scope === GLOBAL_SCOPE) return 'Site-wide content'
  return labelFor(scope.split('/').at(-1)!)
}

export interface DescribeContext {
  readonly defaultLocale: string
  readonly locales: readonly string[]
  readonly index: StudioIndex | null
  readonly addressOf: (scope: string) => { readonly collection: string; readonly slug: string } | null
  readonly collection: (name: string) => EditorCollection | null
  readonly fieldInfo: (scope: string, locale: string, field: string) => FieldInfo | null
  readonly titleOf: (collection: string, slug: string) => string
  readonly hrefOf: (collection: string, slug: string) => string | null
}

export function describeChange(change: Change, ctx: DescribeContext): ChangeDescription {
  const language = ctx.locales.length > 1 ? languageName(change.locale) : null
  const base = { language, schema: null }

  if (change.kind === 'field' || change.kind === 'image') {
    const info = ctx.fieldInfo(change.scope, change.locale, change.field)
    const schema: FieldSchema | null =
      info?.schema ?? (change.kind === 'image' ? { type: 'image' } : inferSchema(change.after ?? change.before))
    const what = info?.label ?? labelFor(change.field, schema)
    const address = ctx.addressOf(change.scope)

    if (address) {
      return {
        ...base,
        what,
        schema,
        place: ctx.titleOf(address.collection, address.slug),
        group: ctx.collection(address.collection)?.label ?? labelFor(address.collection),
        href: ctx.hrefOf(address.collection, address.slug),
      }
    }

    return {
      ...base,
      what,
      schema,
      place: pageName(change.scope, ctx.index),
      group: null,
      href: change.scope === GLOBAL_SCOPE ? null : scopeHref(change.scope, change.locale, ctx.defaultLocale),
    }
  }

  const group = ctx.collection(change.collection)?.label ?? labelFor(change.collection)
  if (change.kind === 'item-reorder') {
    return {
      ...base,
      place: group,
      group: null,
      what: change.order.length === 0 ? words.change.automaticOrder : words.change.order,
      href: null,
    }
  }

  const what = {
    'item-create': words.change.created,
    'item-delete': words.change.deleted,
    'item-rename': words.change.address,
    'item-draft': change.kind === 'item-draft' && change.draft ? words.change.hidden : words.change.shown,
  }[change.kind]

  return {
    ...base,
    what,
    group,
    place: ctx.titleOf(change.collection, change.slug),
    href: change.kind === 'item-delete' ? null : ctx.hrefOf(change.collection, change.slug),
  }
}
