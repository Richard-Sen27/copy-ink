import { describe, expect, it } from 'vitest'
import { isValidSlug, slugify, uniqueSlug } from '../../src/core/slug.js'

describe('slugify', () => {
  it.each([
    ['Hello World', 'hello-world'],
    ['  Hello   World  ', 'hello-world'],
    ['Hello, World!', 'hello-world'],
    ['Ünsere Größe', 'uensere-groesse'],
    ['Café Crème', 'cafe-creme'],
    ['C# and .NET', 'c-and-net'],
    ['---', 'untitled'],
    ['', 'untitled'],
    ['2026 review', '2026-review'],
    ['Привет мир', 'privet-mir'],
    ['Щука и ёж', 'shchuka-i-yozh'],
    ['Žluťoučký kůň', 'zlutoucky-kun'],
    ['u\u0308ber', 'ueber'],
  ])('%o -> %o', (input, expected) => {
    expect(slugify(input)).toBe(expected)
  })

  it('gives a title it cannot spell an address of its own', () => {
    const [japanese, chinese] = [slugify('日本語'), slugify('中文')]

    expect(japanese).toMatch(/^item-[a-z0-9]+$/)
    expect(japanese).not.toBe(chinese)
    expect(slugify('日本語')).toBe(japanese)
    expect(slugify('東京 2026')).not.toBe(slugify('大阪 2026'))
    expect(isValidSlug(japanese) && isValidSlug(slugify('東京 2026'))).toBe(true)
  })

  it('never ends in a dash after truncation', () => {
    const slug = slugify(`${'a'.repeat(79)} tail`)
    expect(slug.endsWith('-')).toBe(false)
    expect(slug.length).toBeLessThanOrEqual(80)
  })
})

describe('uniqueSlug', () => {
  it('returns the base slug when free', () => {
    expect(uniqueSlug('Hello World', [])).toBe('hello-world')
  })

  it('suffixes until free', () => {
    expect(uniqueSlug('Hello World', ['hello-world'])).toBe('hello-world-2')
    expect(uniqueSlug('Hello World', ['hello-world', 'hello-world-2'])).toBe('hello-world-3')
  })
})

describe('uniqueSlug at the length limit', () => {
  it('makes room for the suffix', () => {
    const slug = uniqueSlug('a'.repeat(90), ['a'.repeat(80)])
    expect(slug).toBe(`${'a'.repeat(78)}-2`)
    expect(isValidSlug(slug)).toBe(true)
  })
})

describe('isValidSlug', () => {
  it.each([
    ['hello-world', true],
    ['hello', true],
    ['2026-review', true],
    ['Hello', false],
    ['hello_world', false],
    ['-hello', false],
    ['hello-', false],
    ['hello--world', false],
    ['', false],
  ])('%o -> %s', (slug, expected) => {
    expect(isValidSlug(slug)).toBe(expected)
  })
})
