import { useSyncExternalStore } from 'react'

const QUERY = '(max-width: 640px)'

const subscribe = (listener: () => void): (() => void) => {
  const query = globalThis.matchMedia?.(QUERY)
  query?.addEventListener('change', listener)
  return () => query?.removeEventListener('change', listener)
}

export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => globalThis.matchMedia?.(QUERY).matches ?? false)
}
