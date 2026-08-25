import type { KnownField, KnownScope } from '../../src/types/registry.js'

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
}

const known: KnownField = 'heroTitle'
const unknownButLegal: KnownField = 'anything.else'
export { known, unknownButLegal }
