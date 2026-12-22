import type { ImageNode } from '../../src/core/images.js'
import type { KnownField, KnownScope, ListEntry, ValueOf } from '../../src/types/registry.js'

// With no generated declaration present, every slot widens to `string` so a
// project without `.copy-ink/copy-ink-env.d.ts` still type-checks.
const anyField: KnownField = 'whatever.you.like'
const anyScope: KnownScope = 'about/team'

type Assert<T extends true> = T
type IsAssignable<A, B> = A extends B ? true : false

type FieldAcceptsString = Assert<IsAssignable<string, KnownField>>
type ScopeAcceptsString = Assert<IsAssignable<string, KnownScope>>

export type { FieldAcceptsString, ScopeAcceptsString }
export { anyField, anyScope }

// And once the registry is augmented, the union is what drives autocomplete
// while arbitrary strings stay legal.
declare module '../../src/types/registry.js' {
  interface CopyInkRegistry {
    fields: 'heroTitle' | 'hero.subtitle'
    scopes: '' | 'about'
  }
  interface CopyInkPageData {
    readonly about: {
      readonly 'typed.links'?: readonly { readonly label: string; readonly icon?: ImageNode }[]
      readonly typedTags: readonly ('a' | 'b')[]
    }
    readonly '': { readonly typedYears?: readonly number[]; readonly typedTitle?: string }
  }
}

const known: KnownField = 'heroTitle'
const unknownButLegal: KnownField = 'anything.else'
export { known, unknownButLegal }

// Entries of a declared list are typed, with a scope or without one.
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false

export type EntryChecks = [
  Assert<Same<ListEntry<'typed.links', 'about'>['label'], string>>,
  Assert<Same<ListEntry<'typed.links'>['icon'], ImageNode | undefined>>,
  Assert<Same<ListEntry<'typedTags'>, 'a' | 'b'>>,
  Assert<Same<ListEntry<'typedYears', ''>, number>>,
  // A key added since the last `copy-ink types` run compiles, as `unknown`.
  Assert<Same<ListEntry<'typed.links'>['addedLater'], unknown>>,
  // Whatever nothing declares is `any`: another scope, a non-list, no types at all.
  Assert<Same<ListEntry<'typed.links', 'elsewhere'>, any>>,
  Assert<Same<ListEntry<'typedTitle'>, any>>,
  Assert<Same<ListEntry<'anything'>, any>>,
]

// What `<Copy format>` is given.
export type ValueChecks = [
  Assert<Same<ValueOf<'typedTitle', ''>, string>>,
  Assert<Same<ValueOf<'typedTags'>, readonly ('a' | 'b')[]>>,
  Assert<Same<ValueOf<'anything'>, any>>,
]
