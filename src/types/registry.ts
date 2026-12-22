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

export type CollectionDataFor<Name extends string> =
  CopyInkCollectionData extends Record<Name, infer Data> ? Data : Record<string, unknown>

/**
 * An item's `data`: the generated shape where there is one, and `unknown` for
 * any other key. A field added since the last `copy-ink types` run needs a
 * cast, but it never stops the project compiling.
 */
export type ItemData<Name extends string> = CollectionDataFor<Name> & Record<string, unknown>
