import { describe, expect, it } from 'vitest'
import { CopyInkError } from '../../src/core/errors.js'
import {
  createContentDocument,
  deleteDocumentValue,
  getDocumentValue,
  getPlainValue,
  hasDocumentValue,
  parseContent,
  parseContentDocument,
  serialiseDocument,
  setDocumentValue,
} from '../../src/core/yaml.js'

const SOURCE = `# Homepage copy.
# Keep the hero short — it wraps badly past ~40 characters.
heroTitle: "Hello!"

hero:
  # Shown directly under the title.
  subtitle: "We make things."
  cta: "Get in touch"

aboutImg:
  _type: image
  src: "about.png"
  alt: "The team at work"
  width: 1200
  height: 800
`

describe('parseContent', () => {
  it('parses a mapping', () => {
    expect(parseContent(SOURCE)).toMatchObject({
      heroTitle: 'Hello!',
      hero: { subtitle: 'We make things.', cta: 'Get in touch' },
      aboutImg: { _type: 'image', src: 'about.png', width: 1200 },
    })
  })

  it('treats an empty file as an empty mapping', () => {
    expect(parseContent('')).toEqual({})
    expect(parseContent('# only a comment\n')).toEqual({})
  })

  it('rejects a non-mapping document', () => {
    expect(() => parseContent('- a\n- b\n')).toThrow(/mapping at the top level/)
  })

  it('reports invalid YAML with the file name', () => {
    expect(() => parseContent('a: [1\n', 'content/a.yml')).toThrow(CopyInkError)
    expect(() => parseContent('a: [1\n', 'content/a.yml')).toThrow(/content\/a\.yml/)
  })
})

describe('document round-tripping', () => {
  it('preserves comments across an edit — the whole reason for the Document API', () => {
    const doc = parseContentDocument(SOURCE)
    setDocumentValue(doc, ['heroTitle'], 'Hi there!')
    const out = serialiseDocument(doc)

    expect(out).toContain('# Homepage copy.')
    expect(out).toContain('# Keep the hero short')
    expect(out).toContain('# Shown directly under the title.')
    expect(out).toContain('Hi there!')
    expect(out).not.toContain('Hello!')
  })

  it('preserves unrelated values and structure', () => {
    const doc = parseContentDocument(SOURCE)
    setDocumentValue(doc, ['hero', 'subtitle'], 'We build things.')
    const reparsed = parseContent(serialiseDocument(doc))

    expect(reparsed).toMatchObject({
      heroTitle: 'Hello!',
      hero: { subtitle: 'We build things.', cta: 'Get in touch' },
      aboutImg: { _type: 'image', src: 'about.png' },
    })
  })

  it('creates intermediate mappings for a new nested path', () => {
    const doc = parseContentDocument('heroTitle: "Hi"\n')
    setDocumentValue(doc, ['footer', 'legal', 'copyright'], '© 2026')
    expect(parseContent(serialiseDocument(doc))).toMatchObject({
      footer: { legal: { copyright: '© 2026' } },
    })
  })

  it('writes multi-line strings as block literals', () => {
    const doc = parseContentDocument('body: "old"\n')
    setDocumentValue(doc, ['body'], 'First line.\n\nSecond line.\n')
    const out = serialiseDocument(doc)

    expect(out).toContain('body: |')
    expect(parseContent(out).body).toBe('First line.\n\nSecond line.\n')
  })

  it('always ends with a newline', () => {
    expect(serialiseDocument(parseContentDocument('a: 1'))).toBe('a: 1\n')
  })

  it('reads values by path', () => {
    const doc = parseContentDocument(SOURCE)
    expect(getDocumentValue(doc, ['hero', 'subtitle'])).toBe('We make things.')
    expect(hasDocumentValue(doc, ['hero', 'cta'])).toBe(true)
    expect(hasDocumentValue(doc, ['hero', 'nope'])).toBe(false)
  })

  it('deletes by path', () => {
    const doc = parseContentDocument(SOURCE)
    expect(deleteDocumentValue(doc, ['hero', 'cta'])).toBe(true)
    expect(parseContent(serialiseDocument(doc)).hero).toEqual({ subtitle: 'We make things.' })
  })

  it('reads a mapping as plain JavaScript, not as a live YAML node', () => {
    const doc = parseContentDocument(SOURCE)

    // getDocumentValue hands back the parser's node, whose enumerable fields
    // are internals; spreading it would write those internals to the file.
    expect(Object.keys(getDocumentValue(doc, ['aboutImg']) as object)).toContain('items')

    expect(getPlainValue(doc, ['aboutImg'])).toEqual({
      _type: 'image',
      src: 'about.png',
      alt: 'The team at work',
      width: 1200,
      height: 800,
    })
  })

  it('reads a scalar path plainly', () => {
    expect(getPlainValue(parseContentDocument(SOURCE), ['heroTitle'])).toBe('Hello!')
    expect(getPlainValue(parseContentDocument(SOURCE), ['nope'])).toBeUndefined()
  })

  it('refuses to replace the whole document by path', () => {
    expect(() => setDocumentValue(parseContentDocument('a: 1'), [], {})).toThrow(CopyInkError)
  })
})

describe('createContentDocument', () => {
  it('builds a fresh document for a new collection item', () => {
    const doc = createContentDocument({
      title: 'Hello world',
      date: '2026-03-04',
      body: 'A paragraph.\n\nAnother.\n',
      _draft: true,
    })
    const out = serialiseDocument(doc)

    expect(out).toContain('title: Hello world')
    expect(out).toContain('body: |')
    expect(parseContent(out)).toMatchObject({ title: 'Hello world', _draft: true })
  })
})
