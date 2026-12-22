import { describe, expect, it } from 'vitest'
import {
  hostOf,
  isAllowedHost,
  isImageNode,
  isRemoteSrc,
  resolveImage,
  type ImageNode,
} from '../../src/core/images.js'

const node = (over: Partial<ImageNode> = {}): ImageNode => ({
  _type: 'image',
  src: 'hero.png',
  alt: 'Hero',
  width: 1200,
  height: 800,
  ...over,
})

describe('isImageNode', () => {
  it('requires _type image and a string src', () => {
    expect(isImageNode(node())).toBe(true)
    expect(isImageNode({ _type: 'image' })).toBe(false)
    expect(isImageNode({ _type: 'video', src: 'a.mp4' })).toBe(false)
    expect(isImageNode('hero.png')).toBe(false)
  })
})

describe('isRemoteSrc / hostOf', () => {
  it('detects remote sources', () => {
    expect(isRemoteSrc('https://cdn.example.com/a.png')).toBe(true)
    expect(isRemoteSrc('http://cdn.example.com/a.png')).toBe(true)
    expect(isRemoteSrc('/content/a.png')).toBe(false)
    expect(isRemoteSrc('a.png')).toBe(false)
  })

  it('extracts the hostname', () => {
    expect(hostOf('https://CDN.Example.com/a.png')).toBe('cdn.example.com')
    expect(hostOf('not a url')).toBeNull()
  })
})

describe('isAllowedHost', () => {
  it('matches exactly', () => {
    expect(isAllowedHost('cdn.example.com', ['cdn.example.com'])).toBe(true)
    expect(isAllowedHost('evil.com', ['cdn.example.com'])).toBe(false)
  })

  it('matches one subdomain level for a leading wildcard', () => {
    expect(isAllowedHost('cdn.example.com', ['*.example.com'])).toBe(true)
    expect(isAllowedHost('a.b.example.com', ['*.example.com'])).toBe(false)
    expect(isAllowedHost('example.com', ['*.example.com'])).toBe(false)
  })

  it('does not match a suffix-only lookalike', () => {
    expect(isAllowedHost('notexample.com', ['*.example.com'])).toBe(false)
    expect(isAllowedHost('cdn.example.com.evil.com', ['*.example.com'])).toBe(false)
  })
})

describe('resolveImage', () => {
  const never = () => false
  const base = {
    mirror: 'content/about',
    defaultMirror: 'content/about',
    allowedHosts: ['cdn.example.com'],
    exists: never,
  }

  it('resolves a relative src against the scope mirror', () => {
    expect(resolveImage({ ...base, node: node() })).toMatchObject({
      src: '/content/about/hero.png',
      alt: 'Hero',
      width: 1200,
      height: 800,
      remote: false,
      optimised: true,
      usedDefaultLocale: false,
    })
  })

  it('passes a public-absolute src through untouched', () => {
    expect(resolveImage({ ...base, node: node({ src: '/logo.svg' }) })).toMatchObject({
      src: '/logo.svg',
      remote: false,
      optimised: true,
    })
  })

  it('optimises a remote src from an allowlisted host', () => {
    expect(
      resolveImage({ ...base, node: node({ src: 'https://cdn.example.com/a.png' }) }),
    ).toMatchObject({ remote: true, optimised: true, src: 'https://cdn.example.com/a.png' })
  })

  it('renders an undeclared remote host unoptimised rather than throwing', () => {
    expect(
      resolveImage({ ...base, node: node({ src: 'https://evil.example.org/a.png' }) }),
    ).toMatchObject({ remote: true, optimised: false })
  })

  it('uses the locale mirror when the file exists there', () => {
    expect(
      resolveImage({
        ...base,
        mirror: 'content/de/about',
        defaultMirror: 'content/en/about',
        exists: (p) => p === 'content/de/about/hero.png',
        node: node(),
      }),
    ).toMatchObject({ src: '/content/de/about/hero.png', usedDefaultLocale: false })
  })

  it('falls back to the default locale mirror when the override is absent', () => {
    expect(
      resolveImage({
        ...base,
        mirror: 'content/de/about',
        defaultMirror: 'content/en/about',
        exists: never,
        node: node(),
      }),
    ).toMatchObject({ src: '/content/en/about/hero.png', usedDefaultLocale: true })
  })

  it('keeps alt from the current locale even when the file falls back', () => {
    expect(
      resolveImage({
        ...base,
        mirror: 'content/de/about',
        defaultMirror: 'content/en/about',
        exists: never,
        node: node({ alt: 'Das Team bei der Arbeit' }),
      }),
    ).toMatchObject({ src: '/content/en/about/hero.png', alt: 'Das Team bei der Arbeit' })
  })

  it('reports absent dimensions as null', () => {
    expect(
      resolveImage({ ...base, node: { _type: 'image', src: 'a.png' } }),
    ).toMatchObject({ width: null, height: null, alt: '' })
  })
})

describe('protocol-relative sources', () => {
  const resolve = (allowedHosts: string[]) =>
    resolveImage({
      node: { _type: 'image', src: '//cdn.example.com/a.png' },
      mirror: 'content/about',
      defaultMirror: 'content/about',
      allowedHosts,
      exists: () => false,
    })

  it('are remote, and get the scheme next/image insists on', () => {
    expect(resolve(['cdn.example.com'])).toMatchObject({
      src: 'https://cdn.example.com/a.png',
      remote: true,
      optimised: true,
    })
    expect(resolve([]).optimised).toBe(false)
  })
})
