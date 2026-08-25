/**
 * Client-only surface.
 *
 * `useCopy` is also exported from `copy-ink`, but that entry carries the server
 * components too. Importing it from here guarantees a client component pulls in
 * nothing but the hook, without relying on the bundler to tree-shake.
 */
export { CopyInkProvider, useCopy } from './components/provider.js'
export type { CopyAccessor, CopySnapshot, CopyInkProviderProps } from './components/provider.js'
