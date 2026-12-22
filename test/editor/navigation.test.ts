import { describe, expect, it } from 'vitest'
import { itemHref, scopeHref } from '../../src/core/links.js'
import { hrefIn, placeOf, studioHref } from '../../src/editor/place.js'
import type { EditorBootConfig } from '../../src/editor/types.js'

const boot = {
  locales: ['en', 'de'],
  defaultLocale: 'en',
  adminPath: '/admin',
  collections: [{ name: 'posts', label: 'Posts', slugFrom: 'title', route: '/blog/[slug]', fields: {} }],
} as unknown as EditorBootConfig

describe('placeOf', () => {
  it('reads the language, the page and the item from the address', () => {
    expect(placeOf('/', boot)).toEqual({ scope: '', locale: 'en', item: null })
    expect(placeOf('/de/about/team', boot)).toEqual({ scope: 'about/team', locale: 'de', item: null })
    expect(placeOf('/de/blog/hello', boot)).toMatchObject({ locale: 'de', item: { collection: 'posts', slug: 'hello' } })
    expect(placeOf('/blog', boot).item).toBeNull()
  })

  it('finds the same place in another language', () => {
    expect(hrefIn(placeOf('/de/blog/hello', boot), 'en', boot)).toBe('/blog/hello')
    expect(hrefIn(placeOf('/about', boot), 'de', boot)).toBe('/de/about')
  })
})

describe('studioHref', () => {
  it('addresses pages, items and fields', () => {
    expect(studioHref(boot, { scope: '', field: 'hero.title', locale: 'en' })).toBe('/admin#/page?field=hero.title')
    expect(studioHref(boot, { item: { collection: 'posts', slug: 'a b' }, locale: 'de' })).toBe(
      '/admin#/collection/posts/item/a%20b?language=de',
    )
  })
})

describe('scopeHref', () => {
  it('maps a scope to its path, prefixing only a non-default locale', () => {
    expect(scopeHref('', 'en', 'en')).toBe('/')
    expect(scopeHref('about', 'en', 'en')).toBe('/about')
    expect(scopeHref('', 'de', 'en')).toBe('/de')
    expect(scopeHref('about/team', 'de', 'en')).toBe('/de/about/team')
  })
})

describe('itemHref', () => {
  it('fills the dynamic segment with the slug', () => {
    expect(itemHref('/blog/[slug]', 'a-post', 'en', 'en')).toBe('/blog/a-post')
    expect(itemHref('/blog/[slug]', 'a-post', 'de', 'en')).toBe('/de/blog/a-post')
    expect(itemHref('/[slug]', 'a-post', 'en', 'en')).toBe('/a-post')
  })

  it('escapes a slug rather than trusting it in a URL', () => {
    expect(itemHref('/blog/[slug]', 'a b/c', 'en', 'en')).toBe('/blog/a%20b%2Fc')
  })

  it('is null for a pattern with nothing to fill', () => {
    expect(itemHref('/blog', 'a-post', 'en', 'en')).toBeNull()
  })
})
