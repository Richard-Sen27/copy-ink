/**
 * Where in the studio the client is. Kept in the hash, so the host needs one
 * page and no rewrites, and every place has an address that can be shared.
 */
export type Route =
  | { readonly view: 'overview'; readonly query: string }
  | { readonly view: 'page'; readonly scope: string; readonly field: string | null }
  | { readonly view: 'collection'; readonly collection: string }
  | {
      readonly view: 'item'
      readonly collection: string
      /** Null while a new one is being written. */
      readonly slug: string | null
      readonly field: string | null
    }

export interface Location {
  readonly route: Route
  /** Null means the site's default language. */
  readonly locale: string | null
}

export const OVERVIEW: Route = { view: 'overview', query: '' }

const encode = (path: string): string => path.split('/').map(encodeURIComponent).join('/')

export function formatLocation({ route, locale }: Location): string {
  const params = new URLSearchParams()
  let path = '/'

  switch (route.view) {
    case 'overview':
      if (route.query !== '') params.set('q', route.query)
      break
    case 'page':
      path = route.scope === '' ? '/page' : `/page/${encode(route.scope)}`
      if (route.field) params.set('field', route.field)
      break
    case 'collection':
      path = `/collection/${encode(route.collection)}`
      break
    case 'item':
      path = `/collection/${encode(route.collection)}/${route.slug === null ? 'new' : `item/${encode(route.slug)}`}`
      if (route.field) params.set('field', route.field)
      break
  }

  if (locale) params.set('language', locale)
  const query = params.toString()
  return `#${path}${query === '' ? '' : `?${query}`}`
}

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    // Someone cut a link short. What is left of it is still the best guess.
    return segment
  }
}

/** Anything unrecognised is the overview: a stale link should never be a dead end. */
export function parseLocation(hash: string): Location {
  const [path = '', ...rest] = hash.replace(/^#/, '').split('?')
  const params = new URLSearchParams(rest.join('?'))
  const segments = path.split('/').filter(Boolean).map(decode)
  const field = params.get('field')
  const at = (route: Route): Location => ({ route, locale: params.get('language') })

  if (segments[0] === 'page') return at({ view: 'page', scope: segments.slice(1).join('/'), field })

  if (segments[0] === 'collection' && segments[1]) {
    const collection = segments[1]
    if (segments[2] === 'new') return at({ view: 'item', collection, slug: null, field })
    if (segments[2] === 'item' && segments[3]) {
      return at({ view: 'item', collection, slug: segments[3], field })
    }
    return at({ view: 'collection', collection })
  }

  return at({ view: 'overview', query: params.get('q') ?? '' })
}
