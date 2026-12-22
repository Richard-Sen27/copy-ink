/**
 * copy-ink's own components are tagged with a symbol so context injection can
 * recognise them by identity, surviving re-exports and consumer aliasing.
 */
export const COPY_KIND = Symbol.for('copy-ink.kind')

export type CopyKind = 'field' | 'rich' | 'image' | 'item' | 'list' | 'each'

/** Components that read a single field and therefore accept injected context. */
const FIELD_KINDS = new Set<CopyKind>(['field', 'rich', 'image'])

export function markKind<T extends object>(component: T, kind: CopyKind): T {
  Object.defineProperty(component, COPY_KIND, {
    value: kind,
    enumerable: false,
    configurable: true,
  })
  return component
}

export function kindOf(type: unknown): CopyKind | null {
  if (typeof type !== 'function' && typeof type !== 'object') return null
  if (type === null) return null
  const kind = (type as Record<symbol, unknown>)[COPY_KIND]
  return typeof kind === 'string' ? (kind as CopyKind) : null
}

export function isFieldKind(kind: CopyKind | null): boolean {
  return kind !== null && FIELD_KINDS.has(kind)
}
