// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { anchorId, readAnchor, scanAnchors } from '../../src/editor/anchors.js'

beforeEach(() => {
  document.body.innerHTML = ''
})

function addAnchor(attributes: Record<string, string>, text = 'value'): HTMLElement {
  const element = document.createElement('span')
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
  element.textContent = text
  document.body.appendChild(element)
  return element
}

describe('readAnchor', () => {
  it('reads the anchor around a list', () => {
    const element = addAnchor({ 'data-copy-field': 'tags', 'data-copy-kind': 'list' })
    expect(readAnchor(element)?.kind).toBe('list')
  })

  it('reads every attribute a server component emits', () => {
    const element = addAnchor({
      'data-copy-field': 'title',
      'data-copy-scope': '_collections/posts/hello',
      'data-copy-locale': 'de',
      'data-copy-kind': 'text',
      'data-copy-mirror': 'content/de/_collections/posts/hello',
      'data-copy-collection': 'posts',
      'data-copy-slug': 'hello',
      'data-copy-empty': 'true',
      'data-copy-locked': 'true',
    })

    expect(readAnchor(element)).toMatchObject({
      field: 'title',
      scope: '_collections/posts/hello',
      locale: 'de',
      kind: 'text',
      mirror: 'content/de/_collections/posts/hello',
      collection: 'posts',
      slug: 'hello',
      empty: true,
      locked: true,
    })
  })

  it('defaults optional attributes', () => {
    const anchor = readAnchor(addAnchor({ 'data-copy-field': 'a', 'data-copy-kind': 'text' }))

    expect(anchor).toMatchObject({
      scope: '',
      locale: '',
      collection: null,
      slug: null,
      empty: false,
      locked: false,
    })
  })

  it('rejects an element without a field or with an unknown kind', () => {
    expect(readAnchor(addAnchor({ 'data-copy-kind': 'text' }))).toBeNull()
    expect(readAnchor(addAnchor({ 'data-copy-field': 'a' }))).toBeNull()
    expect(readAnchor(addAnchor({ 'data-copy-field': 'a', 'data-copy-kind': 'video' }))).toBeNull()
  })
})

describe('scanAnchors', () => {
  it('finds every anchor on the page and skips other elements', () => {
    addAnchor({ 'data-copy-field': 'a', 'data-copy-kind': 'text' })
    addAnchor({ 'data-copy-field': 'b', 'data-copy-kind': 'rich' })
    document.body.appendChild(document.createElement('p'))

    expect(scanAnchors().map((anchor) => anchor.field)).toEqual(['a', 'b'])
  })

  it('returns nothing on a visitor page, which has no anchors at all', () => {
    document.body.innerHTML = '<main><h1>Hello!</h1></main>'
    expect(scanAnchors()).toEqual([])
  })
})

describe('anchorId', () => {
  it('is stable and distinguishes locale, scope and field', () => {
    expect(anchorId({ locale: 'en', scope: 'about', field: 'title' })).toBe('en:about:title')
    expect(anchorId({ locale: 'de', scope: 'about', field: 'title' })).not.toBe(
      anchorId({ locale: 'en', scope: 'about', field: 'title' }),
    )
  })
})
