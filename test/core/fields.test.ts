import { describe, expect, it } from 'vitest'
import type { FieldSchema } from '../../src/config/index.js'
import {
  coerceValue,
  emptyValue,
  inferSchema,
  isLockedBy,
  labelFor,
  leafPaths,
  previewValue,
  readPath,
  validateValue,
  valuesEqual,
} from '../../src/core/fields.js'

const links: FieldSchema = {
  type: 'list',
  of: { fields: { label: { type: 'text', required: true }, external: { type: 'boolean' } } },
  max: 2,
}

describe('labelFor', () => {
  it('prettifies a dot path and prefers a declared label', () => {
    expect(labelFor('hero.ctaLabel')).toBe('Hero cta label')
    expect(labelFor('case-studies')).toBe('Case studies')
    expect(labelFor('x', { label: 'Heading' })).toBe('Heading')
  })
})

describe('inferSchema', () => {
  it.each([
    ['a', { type: 'text' }],
    ['a\nb', { type: 'text', multiline: true }],
    [3, { type: 'number' }],
    [true, { type: 'boolean' }],
    [{ _type: 'image', src: 'a.png' }, { type: 'image' }],
    [['a', 'b'], { type: 'list', of: { type: 'text' } }],
    [[], { type: 'list', of: { type: 'text' } }],
    [
      [{ label: 'A' }, { label: 'B', external: true }],
      { type: 'list', of: { fields: { label: { type: 'text' }, external: { type: 'boolean' } } } },
    ],
  ])('%j', (value, expected) => {
    expect(inferSchema(value)).toEqual(expected)
  })

  it('declines what it cannot describe', () => {
    for (const value of [null, { a: 1 }, { _type: 'map' }, ['a', 1], [{ a: 1 }, { a: 'x' }], [{ a: { b: 1 } }]]) {
      expect(inferSchema(value)).toBeNull()
    }
  })
})

describe('coerceValue', () => {
  it.each<[FieldSchema, unknown, unknown]>([
    [{ type: 'number' }, ' 12.5 ', 12.5],
    [{ type: 'number' }, '', null],
    [{ type: 'number' }, 'twelve', 'twelve'],
    [{ type: 'boolean' }, 'false', false],
    [{ type: 'text' }, 12, '12'],
    [{ type: 'select', options: ['a'], multiple: true }, 'a', ['a']],
    [{ type: 'list', of: { type: 'number' } }, ['1', '2'], [1, 2]],
    [links, [{ label: 'A', external: 'true' }], [{ label: 'A', external: true }]],
    [links, null, []],
  ])('%j %j', (schema, input, expected) => {
    expect(coerceValue(schema, input)).toEqual(expected)
  })
})

describe('validateValue', () => {
  it.each<[FieldSchema, unknown]>([
    [{ type: 'text' }, ''],
    [{ type: 'number', min: 1 }, null],
    [{ type: 'date' }, '2024-02-29'],
    [{ type: 'date' }, '2024-02-29T10:00:00Z'],
    [{ type: 'select', options: [{ label: 'A', value: 'a' }] }, 'a'],
    [{ type: 'image' }, { _type: 'image', src: 'a.png', alt: '', width: 2 }],
    [links, [{ label: 'A' }]],
  ])('accepts %j %j', (schema, value) => {
    expect(validateValue(schema, value)).toBeNull()
  })

  it.each<[FieldSchema, unknown, RegExp]>([
    [{ type: 'text', required: true }, '  ', /cannot be empty/],
    [{ type: 'text', maxLength: 2 }, 'abc', /at most 2/],
    [{ type: 'text' }, { a: 1 }, /has to be text/],
    [{ type: 'number' }, 'x', /Enter a number/],
    [{ type: 'number', max: 3 }, 4, /3 or less/],
    [{ type: 'date' }, '2023-02-31', /valid date/],
    [{ type: 'select', options: ['a'], multiple: true }, ['b'], /Choose from the list/],
    [{ type: 'image' }, { _type: 'image', src: '' }, /Choose an image/],
    [links, [{ label: '' }], /Entry 1, Label: This cannot be empty/],
    [links, [{ label: 'a', nope: 1 }], /unexpected field "nope"/],
    [links, [{ label: 'a' }, { label: 'b' }, { label: 'c' }], /at most 2 entries/],
  ])('refuses %j %j', (schema, value, message) => {
    expect(validateValue(schema, value)).toMatch(message)
  })
})

describe('comparing and previewing', () => {
  it('treats every kind of empty alike, and structure by content', () => {
    expect(valuesEqual(null, '')).toBe(true)
    expect(valuesEqual([{ a: 1, b: null }], [{ a: 1 }])).toBe(true)
    expect(valuesEqual(['a', 'b'], ['b', 'a'])).toBe(false)
    expect(valuesEqual(0, null)).toBe(false)
  })

  it('previews on one line', () => {
    expect(previewValue([{ label: 'Home' }, { label: 'About' }])).toBe('Home, About')
    expect(previewValue(false)).toBe('No')

    const level = { type: 'select', options: [{ value: 'a', label: 'Easy' }], multiple: true } as const
    expect(previewValue(['a', 'gone'], level)).toBe('Easy, gone')
    expect(previewValue([{ on: true, level: 'a' }], { type: 'list', of: { fields: { level } } })).toBe('Easy')
    expect(previewValue({ _type: 'image', src: 'a.png', alt: 'A team' })).toBe('A team')
  })
})

describe('paths', () => {
  it('never resolves to something inherited', () => {
    expect(readPath({}, ['constructor'])).toBeUndefined()
  })

  it('lists leaves and leaves reserved keys out', () => {
    expect(
      leafPaths({ a: 1, hero: { b: 'x' }, img: { _type: 'image', src: 'x' }, list: [1], _locked: ['a'] }),
    ).toEqual(['a', 'hero.b', 'img', 'list'])
  })

  it('locks in both directions', () => {
    expect(isLockedBy(['legal'], 'legal.notice')).toBe(true)
    expect(isLockedBy(['legal.notice'], 'legal')).toBe(true)
    expect(isLockedBy(['legal'], 'legalNotice')).toBe(false)
  })

  it('has a starting value for every type', () => {
    expect(emptyValue({ type: 'boolean' })).toBe(false)
    expect(emptyValue(links)).toEqual([])
    expect(emptyValue({ type: 'number' })).toBeNull()
  })
})
