import type { ImageNode } from '../core/images.js'

/**
 * Augmented by `copy-ink types`, which writes `.copy-ink/copy-ink-env.d.ts`.
 *
 * Before that file exists every slot is absent, so each `Known*` type widens to
 * plain `string` and nothing a dev writes is rejected. Once generated, the
 * unions drive autocomplete while `string & {}` keeps arbitrary values legal —
 * so a stale manifest can never turn a working project red.
 */
export interface CopyInkRegistry {}

type Slot<K extends string> = CopyInkRegistry extends Record<K, infer V>
  ? V extends string
    ? V
    : never
  : never

type Suggest<K extends string> = [Slot<K>] extends [never]
  ? string
  : Slot<K> | (string & Record<never, never>)

export type KnownField = Suggest<'fields'>
export type KnownScope = Suggest<'scopes'>
export type KnownCollection = Suggest<'collections'>
export type KnownLocale = Suggest<'locales'>

/**
 * Shape of each collection's items, filled in by `copy-ink types` from the
 * schemas in `copy-ink.config`.
 */
export interface CopyInkCollectionData {}

/**
 * Shape of each page's declared fields, keyed by scope and then by dot path,
 * filled in by `copy-ink types` from `pages` in `copy-ink.config`.
 */
export interface CopyInkPageData {}

export type CollectionDataFor<Name extends string> =
  CopyInkCollectionData extends Record<Name, infer Data> ? Data : Record<string, unknown>

/**
 * An item's `data`: the generated shape where there is one, and `unknown` for
 * any other key. A field added since the last `copy-ink types` run needs a
 * cast, but it never stops the project compiling.
 */
export type ItemData<Name extends string> = CollectionDataFor<Name> & Record<string, unknown>

type FieldIn<Data, Field> = Data extends unknown
  ? Field extends keyof Data
    ? NonNullable<Data[Field]>
    : never
  : never

/**
 * With no `scope` the route or an enclosing item decides, which types cannot
 * see, so every place declaring the field is a candidate.
 */
type DeclaredField<Field, Scope> = [Scope] extends [string]
  ? Scope extends keyof CopyInkPageData
    ? FieldIn<CopyInkPageData[Scope], Field>
    : never
  : FieldIn<
      | CopyInkPageData[keyof CopyInkPageData]
      | CopyInkCollectionData[keyof CopyInkCollectionData],
      Field
    >

/** A declared field's value. `any` where nothing declares it, as with `ListEntry`. */
export type ValueOf<Field, Scope = undefined> = [DeclaredField<Field, Scope>] extends [never]
  ? any
  : DeclaredField<Field, Scope>

type EntryOf<List> = List extends readonly (infer Entry)[]
  ? Entry extends ImageNode | string | number | boolean
    ? Entry
    : Entry & Record<string, unknown>
  : never

/**
 * One entry of a list field. `any` where nothing declares the field: types that
 * have not been generated yet must not stop a project compiling, and `unknown`
 * would do that at the first `entry.label`.
 */
export type ListEntry<Field, Scope = undefined> = [EntryOf<DeclaredField<Field, Scope>>] extends [never]
  ? any
  : EntryOf<DeclaredField<Field, Scope>>
