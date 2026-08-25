import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  decodeEntities,
  markdownToPlainText,
  renderMarkdown,
  sanitiseHref,
} from '../../src/rich/markdown.js'

const html = (source: string): string => renderToStaticMarkup(<>{renderMarkdown(source)}</>)

describe('decodeEntities', () => {
  it.each([
    ['a &amp; b', 'a & b'],
    ['&lt;tag&gt;', '<tag>'],
    ['&#65;&#66;', 'AB'],
    ['&#x41;', 'A'],
    ['&unknownentity;', '&unknownentity;'],
    ['plain', 'plain'],
  ])('%o -> %o', (input, expected) => {
    expect(decodeEntities(input)).toBe(expected)
  })

  it('leaves an out-of-range code point alone', () => {
    expect(decodeEntities('&#99999999;')).toBe('&#99999999;')
  })
})

describe('sanitiseHref', () => {
  it.each([
    'https://example.com/a',
    'http://example.com',
    'mailto:a@b.test',
    'tel:+441234567890',
    '/about',
    'about',
    '#anchor',
    '//cdn.example.com/a.png',
  ])('allows %o', (href) => {
    expect(sanitiseHref(href)).not.toBeNull()
  })

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    '  javascript:alert(1)  ',
    'data:text/html;base64,PHNjcmlwdD4=',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'ftp://example.com',
    '',
  ])('rejects %o', (href) => {
    expect(sanitiseHref(href)).toBeNull()
  })

  it('rejects a scheme smuggled past a naive check with control characters', () => {
    expect(sanitiseHref('java\tscript:alert(1)')).toBeNull()
    expect(sanitiseHref('java\nscript:alert(1)')).toBeNull()
    expect(sanitiseHref('jav&#9;ascript:alert(1)')).toBeNull()
    expect(sanitiseHref('&#106;avascript:alert(1)')).toBeNull()
  })
})

describe('renderMarkdown allowlist', () => {
  it('renders paragraphs', () => {
    expect(html('Hello there.')).toBe('<p>Hello there.</p>')
  })

  it('renders bold and italic', () => {
    expect(html('**bold** and *italic*')).toBe('<p><strong>bold</strong> and <em>italic</em></p>')
  })

  it('renders every heading level and clamps beyond six', () => {
    expect(html('# One')).toBe('<h1>One</h1>')
    expect(html('###### Six')).toBe('<h6>Six</h6>')
  })

  it('renders unordered and ordered lists', () => {
    expect(html('- one\n- two')).toBe('<ul><li>one</li><li>two</li></ul>')
    expect(html('1. one\n2. two')).toBe('<ol><li>one</li><li>two</li></ol>')
  })

  it('honours a non-default ordered list start', () => {
    expect(html('3. three\n4. four')).toContain('<ol start="3">')
  })

  it('renders links and marks external ones noreferrer', () => {
    expect(html('[a](https://example.com)')).toBe(
      '<p><a href="https://example.com" rel="noreferrer">a</a></p>',
    )
    expect(html('[a](/about)')).toBe('<p><a href="/about">a</a></p>')
  })

  it('renders a blockquote and inline code', () => {
    expect(html('> quoted')).toBe('<blockquote><p>quoted</p></blockquote>')
    expect(html('use `npm i`')).toBe('<p>use <code>npm i</code></p>')
  })

  it('returns null for empty input', () => {
    expect(renderMarkdown('')).toBeNull()
    expect(renderMarkdown('   ')).toBeNull()
  })
})

describe('renderMarkdown safety', () => {
  it('never emits a script tag', () => {
    const out = html('<script>alert(1)</script>')
    expect(out).not.toContain('<script')
    expect(out).toContain('alert(1)')
  })

  it('drops inline HTML tags but keeps their text', () => {
    const out = html('Hello <b onclick="steal()">world</b>')
    expect(out).not.toContain('<b')
    expect(out).not.toContain('onclick')
    expect(out).toContain('world')
  })

  it('degrades a dangerous link to plain text without losing the label', () => {
    const out = html('[click me](javascript:alert(1))')
    expect(out).not.toContain('javascript')
    expect(out).not.toContain('<a')
    expect(out).toContain('click me')
  })

  it('does not render images, which are Copy.Image territory', () => {
    expect(html('![alt](https://example.com/a.png)')).not.toContain('<img')
  })

  it('keeps fenced code content as text rather than dropping it', () => {
    const out = html('```js\nconst x = 1\n```')
    expect(out).not.toContain('<pre')
    expect(out).toContain('const x = 1')
  })

  it('escapes angle brackets a client types literally', () => {
    expect(html('5 < 6 and 7 > 6')).toContain('&lt;')
  })
})

describe('markdownToPlainText', () => {
  it('flattens structure to one line', () => {
    expect(markdownToPlainText('# Title\n\nSome **bold** text.\n\n- a\n- b')).toBe(
      'Title Some bold text. a b',
    )
  })

  it('strips HTML', () => {
    expect(markdownToPlainText('<b>hi</b>')).toBe('hi')
  })

  it('is empty for empty input', () => {
    expect(markdownToPlainText('')).toBe('')
  })
})
