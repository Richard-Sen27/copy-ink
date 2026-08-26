import { describe, expect, it } from 'vitest'
import { itemHref, scopeHref } from '../../src/editor/links.js'
import { buildScopeTree } from '../../src/editor/tree.js'

describe('buildScopeTree', () => {
  it('nests scopes and labels each by its last segment', () => {
    expect(buildScopeTree(['', 'about', 'about/team', 'blog'])).toEqual([
      { scope: '', label: '/', depth: 0, navigable: true },
      { scope: 'about', label: 'about', depth: 1, navigable: true },
      { scope: 'about/team', label: 'team', depth: 2, navigable: true },
      { scope: 'blog', label: 'blog', depth: 1, navigable: true },
    ])
  })

  it('fills in an ancestor with no content file of its own', () => {
    const tree = buildScopeTree(['blog/archive/2026'])

    expect(tree.map((node) => [node.scope, node.navigable])).toEqual([
      ['blog', false],
      ['blog/archive', false],
      ['blog/archive/2026', true],
    ])
  })

  it('keeps a child under its parent rather than beside a similar name', () => {
    // Locale-aware sorting puts `blogging` between these two; codepoint order
    // does not, which is the whole point.
    expect(buildScopeTree(['blogging', 'blog', 'blog/archive']).map((node) => node.scope)).toEqual([
      'blog',
      'blog/archive',
      'blogging',
    ])
  })

  it('handles an empty site', () => {
    expect(buildScopeTree([])).toEqual([])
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
