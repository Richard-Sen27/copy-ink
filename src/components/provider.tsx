'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { getAtPath, isMissingValue, parseFieldPath, type ContentData } from '../core/path-expr.js'
import type { KnownField } from '../types/registry.js'

export interface CopySnapshot {
  readonly scope: string
  readonly locale: string
  readonly data: ContentData
}

export interface CopyAccessor {
  readonly scope: string
  readonly locale: string
  /** Coerced to a string; missing fields read as `''`. */
  get(field: KnownField): string
  /** The raw parsed value, including typed nodes. */
  raw<Value = unknown>(field: KnownField): Value
  has(field: KnownField): boolean
}

const SnapshotContext = createContext<CopySnapshot | null>(null)

export interface CopyInkProviderProps {
  value: CopySnapshot
  children: ReactNode
}

/**
 * Publishes one scope's content to client components. Rendered for you by the
 * server-side `<CopyProvider>`; use this directly only if you are loading the
 * data yourself.
 */
export function CopyInkProvider({ value, children }: CopyInkProviderProps): ReactNode {
  return <SnapshotContext.Provider value={value}>{children}</SnapshotContext.Provider>
}

/**
 * Reads copy from a client component, for the places a component cannot go:
 * `alt`, `title`, `placeholder` and other attribute strings.
 */
export function useCopy(): CopyAccessor {
  const snapshot = useContext(SnapshotContext)

  if (!snapshot) {
    throw new Error(
      'useCopy() was called outside a <CopyProvider>. Wrap the page (or layout) in <CopyProvider> from copy-ink/server.',
    )
  }

  return useMemo(() => {
    const read = (field: string): unknown => getAtPath(snapshot.data, parseFieldPath(field))

    return {
      scope: snapshot.scope,
      locale: snapshot.locale,
      raw: <Value,>(field: string) => read(field) as Value,
      has: (field) => !isMissingValue(read(field)),
      get: (field) => {
        const value = read(field)
        if (value === undefined || value === null) return ''
        if (typeof value === 'string') return value
        if (typeof value === 'number' || typeof value === 'boolean') return String(value)
        return ''
      },
    }
  }, [snapshot])
}
