import { describe, expect, it } from 'vitest'
import { isCamelCaseKey, isReservedKey, validateContentKeys } from '../../src/core/naming.js'

describe('isCamelCaseKey', () => {
  it.each([
    ['heroTitle', true],
    ['hero', true],
    ['h1', true],
    ['hero2Title', true],
    ['HeroTitle', false],
    ['hero_title', false],
    ['hero-title', false],
    ['hero title', false],
    ['2hero', false],
    ['', false],
  ])('%s -> %s', (key, expected) => {
    expect(isCamelCaseKey(key)).toBe(expected)
  })
})

describe('isReservedKey', () => {
  it('reserves meta and every underscore-prefixed key', () => {
    expect(isReservedKey('meta')).toBe(true)
    expect(isReservedKey('_type')).toBe(true)
    expect(isReservedKey('_anythingAtAll')).toBe(true)
    expect(isReservedKey('heroTitle')).toBe(false)
  })
})

describe('validateContentKeys', () => {
  it('accepts a well-formed tree', () => {
    const issues = validateContentKeys({
      heroTitle: 'Hello',
      hero: { subtitle: 'We make things', cta: 'Get in touch' },
      aboutImg: { _type: 'image', src: 'a.png', alt: 'x' },
    })
    expect(issues).toEqual([])
  })

  it('rejects non-camelCase keys at any depth', () => {
    const issues = validateContentKeys({ hero: { Sub_title: 'x' } })
    expect(issues).toHaveLength(1)
    expect(issues[0]?.code).toBe('not-camel-case')
    expect(issues[0]?.message).toContain('hero.Sub_title')
  })

  it('rejects dots in key names', () => {
    const issues = validateContentKeys({ 'hero.subtitle': 'x' })
    expect(issues.map((i) => i.code)).toContain('dot-in-key')
  })

  it('rejects unknown underscore keys but allows known ones', () => {
    expect(validateContentKeys({ img: { _type: 'image', _draft: true } })).toEqual([])

    const issues = validateContentKeys({ img: { _mine: 1 } })
    expect(issues).toHaveLength(1)
    expect(issues[0]?.code).toBe('unknown-underscore-key')
  })

  it('leaves meta alone when autoMetadata is off', () => {
    expect(validateContentKeys({ meta: { title: 'x', description: 'y' } })).toEqual([])
  })

  it('flags a meta conflict when autoMetadata is on', () => {
    const issues = validateContentKeys(
      { meta: { title: 'x', openGraph: {}, heroTitle: 'mine' } },
      { autoMetadata: true, file: 'a.yml' },
    )
    expect(issues).toHaveLength(1)
    expect(issues[0]?.code).toBe('meta-conflict')
    expect(issues[0]?.message).toContain('meta.heroTitle')
    expect(issues[0]?.file).toBe('a.yml')
  })

  it('accepts the documented meta block with autoMetadata on', () => {
    expect(validateContentKeys({ meta: { title: 'x', description: 'y' } }, { autoMetadata: true })).toEqual([])
    expect(validateContentKeys({ meta: 'x' }, { autoMetadata: true })[0]?.code).toBe('meta-conflict')
  })

  it('does not descend into meta', () => {
    const issues = validateContentKeys({ meta: { some_key: 'x' } })
    expect(issues).toEqual([])
  })

  it('ignores non-object input', () => {
    expect(validateContentKeys('hello')).toEqual([])
    expect(validateContentKeys(null)).toEqual([])
    expect(validateContentKeys([1, 2])).toEqual([])
  })
})
