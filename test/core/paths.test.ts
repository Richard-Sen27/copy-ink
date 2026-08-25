import { describe, expect, it } from 'vitest'
import { CopyInkError } from '../../src/core/errors.js'
import { memoryFs } from '../../src/core/fs.js'
import {
  collectionItemScope,
  contentWritePath,
  detectLocaleLayout,
  listScopes,
  localeRoot,
  mirrorDir,
  normaliseScope,
  resolveContentFile,
  routeToScope,
  stripRouteGroups,
} from '../../src/core/paths.js'

describe('normaliseScope', () => {
  it.each([
    [undefined, ''],
    [null, ''],
    ['', ''],
    ['/', ''],
    ['about', 'about'],
    ['/about/', 'about'],
    ['about/team', 'about/team'],
    ['_global', '_global'],
  ])('%o -> %o', (input, expected) => {
    expect(normaliseScope(input as string)).toBe(expected)
  })

  it.each(['..', 'about/../secret', 'about//team', 'a/./b'])('rejects %o', (input) => {
    expect(() => normaliseScope(input)).toThrow(CopyInkError)
  })
})

describe('stripRouteGroups', () => {
  it('drops group segments that never appear in a URL', () => {
    expect(stripRouteGroups(['(marketing)', 'about'])).toEqual(['about'])
    expect(stripRouteGroups(['about', '(x)', 'team'])).toEqual(['about', 'team'])
  })
})

describe('detectLocaleLayout', () => {
  it('is root mode when no default-locale folder exists', () => {
    const fs = memoryFs({ 'content/_index.yml': '', 'content/de/_index.yml': '' })
    expect(detectLocaleLayout(fs, 'content', 'en')).toBe('root')
  })

  it('is foldered mode when a default-locale folder exists alone', () => {
    const fs = memoryFs({ 'content/en/_index.yml': '', 'content/de/_index.yml': '' })
    expect(detectLocaleLayout(fs, 'content', 'en')).toBe('foldered')
  })

  it('refuses to resolve when both layouts are present', () => {
    const fs = memoryFs({ 'content/_index.yml': '', 'content/en/_index.yml': '' })
    expect(() => detectLocaleLayout(fs, 'content', 'en')).toThrow(CopyInkError)
    expect(() => detectLocaleLayout(fs, 'content', 'en')).toThrow(/both at/)
  })

  it('treats a root _collections folder as root-mode content', () => {
    const fs = memoryFs({
      'content/_collections/posts/a.yml': '',
      'content/en/_index.yml': '',
    })
    expect(() => detectLocaleLayout(fs, 'content', 'en')).toThrow(/AMBIGUOUS|both at/)
  })

  it('is root mode for an empty content dir', () => {
    expect(detectLocaleLayout(memoryFs(), 'content', 'en')).toBe('root')
  })
})

describe('localeRoot', () => {
  it('keeps the default locale at the root in root mode', () => {
    expect(localeRoot('content', 'root', 'en', 'en')).toBe('content')
    expect(localeRoot('content', 'root', 'de', 'en')).toBe('content/de')
  })

  it('folders every locale in foldered mode', () => {
    expect(localeRoot('content', 'foldered', 'en', 'en')).toBe('content/en')
    expect(localeRoot('content', 'foldered', 'de', 'en')).toBe('content/de')
  })
})

describe('resolveContentFile', () => {
  it('resolves the flat form', () => {
    const fs = memoryFs({ 'content/contact.yml': '' })
    expect(resolveContentFile(fs, 'content', 'contact')).toEqual({
      path: 'content/contact.yml',
      form: 'flat',
    })
  })

  it('resolves the nested form', () => {
    const fs = memoryFs({ 'content/about/_index.yml': '' })
    expect(resolveContentFile(fs, 'content', 'about')).toEqual({
      path: 'content/about/_index.yml',
      form: 'nested',
    })
  })

  it('resolves the root index', () => {
    const fs = memoryFs({ 'content/_index.yml': '' })
    expect(resolveContentFile(fs, 'content', '')?.path).toBe('content/_index.yml')
  })

  it('resolves _global', () => {
    const fs = memoryFs({ 'content/_global.yml': '' })
    expect(resolveContentFile(fs, 'content', '_global')?.path).toBe('content/_global.yml')
  })

  it('reads .yaml as well as .yml', () => {
    const fs = memoryFs({ 'content/contact.yaml': '' })
    expect(resolveContentFile(fs, 'content', 'contact')?.path).toBe('content/contact.yaml')
  })

  it('errors when both flat and nested forms exist', () => {
    const fs = memoryFs({ 'content/about.yml': '', 'content/about/_index.yml': '' })
    expect(() => resolveContentFile(fs, 'content', 'about')).toThrow(/flat and a nested/)
  })

  it('errors when both extensions exist', () => {
    const fs = memoryFs({ 'content/about.yml': '', 'content/about.yaml': '' })
    expect(() => resolveContentFile(fs, 'content', 'about')).toThrow(/\.yml and a \.yaml/)
  })

  it('returns null when nothing exists', () => {
    expect(resolveContentFile(memoryFs(), 'content', 'nope')).toBeNull()
  })
})

describe('contentWritePath', () => {
  it('writes back to the resolved file', () => {
    const fs = memoryFs({ 'content/about/_index.yaml': '' })
    expect(contentWritePath(fs, 'content', 'about')).toBe('content/about/_index.yaml')
  })

  it('defaults new leaves to the flat .yml form', () => {
    expect(contentWritePath(memoryFs(), 'content', 'contact')).toBe('content/contact.yml')
  })

  it('uses the nested form when a folder already stands in for the scope', () => {
    const fs = memoryFs({ 'content/about/team.yml': '' })
    expect(contentWritePath(fs, 'content', 'about')).toBe('content/about/_index.yml')
  })

  it('never writes .yaml for a new file', () => {
    expect(contentWritePath(memoryFs(), 'content', '')).toBe('content/_index.yml')
  })
})

describe('routeToScope', () => {
  const options = { locales: ['en', 'de', 'fr'], defaultLocale: 'en' }

  it.each([
    ['/', '', 'en'],
    ['/contact', 'contact', 'en'],
    ['/about/team', 'about/team', 'en'],
    ['/de', '', 'de'],
    ['/de/about/team', 'about/team', 'de'],
    ['/about?x=1', 'about', 'en'],
    ['/about#top', 'about', 'en'],
  ])('%s -> scope %o locale %o', (pathname, scope, locale) => {
    expect(routeToScope(pathname, options)).toEqual({ scope, locale })
  })

  it('strips route groups', () => {
    expect(routeToScope('/(marketing)/about', options)).toEqual({ scope: 'about', locale: 'en' })
  })
})

describe('mirrorDir', () => {
  it('omits the locale for the default locale in root mode', () => {
    expect(mirrorDir('about', 'en', { imageMirror: 'content', layout: 'root', defaultLocale: 'en' })).toBe(
      'content/about',
    )
  })

  it('includes a non-default locale in root mode', () => {
    expect(mirrorDir('about', 'de', { imageMirror: 'content', layout: 'root', defaultLocale: 'en' })).toBe(
      'content/de/about',
    )
  })

  it('always includes the locale in foldered mode', () => {
    expect(
      mirrorDir('about', 'en', { imageMirror: 'content', layout: 'foldered', defaultLocale: 'en' }),
    ).toBe('content/en/about')
  })

  it('handles the root scope', () => {
    expect(mirrorDir('', 'en', { imageMirror: 'content', layout: 'root', defaultLocale: 'en' })).toBe(
      'content',
    )
  })
})

describe('collectionItemScope', () => {
  it('joins the collection path and slug', () => {
    expect(collectionItemScope('_collections/posts', 'hello-world')).toBe(
      '_collections/posts/hello-world',
    )
  })
})

describe('listScopes', () => {
  it('lists every addressable page and skips collections', () => {
    const fs = memoryFs({
      'content/_index.yml': '',
      'content/contact.yml': '',
      'content/_global.yml': '',
      'content/about/_index.yml': '',
      'content/about/team.yml': '',
      'content/_collections/posts/hello.yml': '',
    })

    expect(listScopes(fs, 'content').map((s) => s.scope)).toEqual([
      '',
      '_global',
      'about',
      'about/team',
      'contact',
    ])
  })

  it('returns nothing for a missing directory', () => {
    expect(listScopes(memoryFs(), 'content')).toEqual([])
  })
})
