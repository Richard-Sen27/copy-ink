import { describe, expect, it } from 'vitest'
import { CopyInkError } from '../../src/core/errors.js'
import {
  collectFieldPaths,
  getAtPath,
  isTypedNode,
  parseFieldPath,
  toText,
} from '../../src/core/path-expr.js'

describe('parseFieldPath', () => {
  it('splits on dots', () => {
    expect(parseFieldPath('hero.subtitle')).toEqual(['hero', 'subtitle'])
    expect(parseFieldPath('heroTitle')).toEqual(['heroTitle'])
  })

  it.each(['', '   ', 'hero.', '.hero', 'hero..subtitle'])('rejects %o', (input) => {
    expect(() => parseFieldPath(input)).toThrow(CopyInkError)
  })
})

describe('isTypedNode', () => {
  it('is structural, not positional', () => {
    expect(isTypedNode({ _type: 'image', src: 'a.png' })).toBe(true)
    expect(isTypedNode({ deeply: { nested: { _type: 'image' } } })).toBe(false)
    expect(isTypedNode({ subtitle: 'x' })).toBe(false)
    expect(isTypedNode({ _type: 12 })).toBe(false)
    expect(isTypedNode(null)).toBe(false)
    expect(isTypedNode(['_type'])).toBe(false)
  })
})

describe('getAtPath', () => {
  const data = {
    heroTitle: 'Hello!',
    hero: { subtitle: 'We make things' },
    aboutImg: { _type: 'image', src: 'about.png', alt: 'The team' },
  }

  it('reads plain and nested values', () => {
    expect(getAtPath(data, ['heroTitle'])).toBe('Hello!')
    expect(getAtPath(data, ['hero', 'subtitle'])).toBe('We make things')
  })

  it('reads through a typed node', () => {
    expect(getAtPath(data, ['aboutImg', 'alt'])).toBe('The team')
    expect(getAtPath(data, ['aboutImg'])).toMatchObject({ _type: 'image' })
  })

  it('returns undefined for a missing path rather than throwing', () => {
    expect(getAtPath(data, ['nope'])).toBeUndefined()
    expect(getAtPath(data, ['heroTitle', 'deeper'])).toBeUndefined()
  })
})

describe('collectFieldPaths', () => {
  it('treats typed nodes as leaves and skips underscore keys', () => {
    expect(
      collectFieldPaths({
        heroTitle: 'a',
        hero: { subtitle: 'b', cta: 'c' },
        img: { _type: 'image', src: 'x.png', alt: 'y' },
        _draft: true,
      }).sort(),
    ).toEqual(['hero.cta', 'hero.subtitle', 'heroTitle', 'img'])
  })
})

describe('toText', () => {
  it('renders scalars', () => {
    expect(toText('hi', 'f')).toBe('hi')
    expect(toText(42, 'f')).toBe('42')
    expect(toText(true, 'f')).toBe('true')
    expect(toText(new Date('2026-03-04T00:00:00Z'), 'f')).toBe('2026-03-04')
  })

  it('refuses typed nodes and containers', () => {
    expect(() => toText({ _type: 'image', src: 'a' }, 'aboutImg')).toThrow(/image node, not text/)
    expect(() => toText({ a: 1 }, 'hero')).toThrow(/mapping, not text/)
    expect(() => toText([1], 'list')).toThrow(/list, not text/)
  })
})
