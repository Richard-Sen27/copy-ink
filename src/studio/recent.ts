import type { Route } from './route.js'

type Place = Extract<Route, { view: 'page' | 'item' }>

const LIMIT = 6

const storageKey = (apiPath: string): string => `copy-ink:recent:${apiPath}`

const samePlace = (a: Place, b: Place): boolean =>
  a.view === 'page'
    ? b.view === 'page' && a.scope === b.scope
    : b.view === 'item' && a.collection === b.collection && a.slug === b.slug

/** Places opened last, newest first. A convenience only: any failure is an empty list. */
export function readRecent(apiPath: string): readonly Place[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey(apiPath)) ?? '[]')
    return Array.isArray(stored)
      ? stored.filter(
          (entry): entry is Place =>
            (entry?.view === 'page' && typeof entry.scope === 'string') ||
            (entry?.view === 'item' && typeof entry.collection === 'string' && typeof entry.slug === 'string'),
        )
      : []
  } catch {
    return []
  }
}

export function rememberRecent(apiPath: string, route: Route): void {
  if (route.view !== 'page' && !(route.view === 'item' && route.slug !== null)) return
  const place = { ...route, field: null } as Place

  try {
    const next = [place, ...readRecent(apiPath).filter((entry) => !samePlace(entry, place))]
    localStorage.setItem(storageKey(apiPath), JSON.stringify(next.slice(0, LIMIT)))
  } catch {
    // Storage is off or full; the list just stays short.
  }
}
