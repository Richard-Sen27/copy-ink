/**
 * Site paths as the middleware reads them back: the default locale is
 * unprefixed, every other locale leads.
 */
function withLocale(path: string, locale: string, defaultLocale: string): string {
  if (locale === defaultLocale) return path
  return `/${locale}${path === '/' ? '' : path}`
}

export function scopeHref(scope: string, locale: string, defaultLocale: string): string {
  return withLocale(scope === '' ? '/' : `/${scope}`, locale, defaultLocale)
}

/**
 * Fills a collection's item route with one slug — `/blog/[slug]` and
 * `a-post` give `/blog/a-post`. Null when the pattern has no dynamic segment
 * to fill, which the editor reads as "this item cannot be opened".
 */
export function itemHref(
  pattern: string,
  slug: string,
  locale: string,
  defaultLocale: string,
): string | null {
  const segments = pattern.split('/')
  const dynamic = segments.findIndex(
    (segment) => segment.startsWith('[') && segment.endsWith(']'),
  )

  if (dynamic === -1) return null

  const path = segments
    .map((segment, index) => (index === dynamic ? encodeURIComponent(slug) : segment))
    .join('/')

  return withLocale(path, locale, defaultLocale)
}
