import { itemHref, scopeHref } from '../core/links.js'
import { routeToScope } from '../core/paths.js'
import type { EditorBootConfig } from './types.js'

/** Which page the client is looking at, as told by its address. */
export interface Place {
  readonly scope: string
  readonly locale: string
  /** Set on the page of one item of a collection. */
  readonly item: { readonly collection: string; readonly slug: string } | null
}

/**
 * Read from the address rather than from the boot config, because the layout
 * that provides the config does not render again on a client-side navigation.
 */
export function placeOf(pathname: string, boot: EditorBootConfig): Place {
  const { scope, locale } = routeToScope(pathname, boot)
  const segments = scope.split('/')

  for (const collection of boot.collections) {
    const pattern = collection.route?.split('/').filter(Boolean)
    if (pattern?.length !== segments.length) continue

    const dynamic = pattern.findIndex((segment) => segment.startsWith('['))
    if (dynamic === -1 || !pattern.every((segment, index) => index === dynamic || segment === segments[index])) continue
    return { scope, locale, item: { collection: collection.name, slug: segments[dynamic]! } }
  }

  return { scope, locale, item: null }
}

/** The same page in another language. */
export function hrefIn(place: Place, locale: string, boot: EditorBootConfig): string {
  const route = place.item && boot.collections.find((entry) => entry.name === place.item!.collection)?.route
  return (
    (route && itemHref(route, place.item!.slug, locale, boot.defaultLocale)) ??
    scopeHref(place.scope, locale, boot.defaultLocale)
  )
}

const encode = (path: string): string => path.split('/').map(encodeURIComponent).join('/')

export interface StudioTarget {
  readonly scope?: string
  readonly item?: { readonly collection: string; readonly slug: string }
  readonly field?: string
  readonly locale: string
}

/** Where in the studio something is edited; `studio/route.ts` reads it back. */
export function studioHref(boot: EditorBootConfig, target?: StudioTarget): string {
  if (!target) return boot.adminPath

  const params = new URLSearchParams()
  if (target.field) params.set('field', target.field)
  if (target.locale !== boot.defaultLocale) params.set('language', target.locale)
  const query = params.toString()

  const path = target.item
    ? `/collection/${encode(target.item.collection)}/item/${encode(target.item.slug)}`
    : `/page${target.scope ? `/${encode(target.scope)}` : ''}`
  return `${boot.adminPath}#${path}${query === '' ? '' : `?${query}`}`
}
