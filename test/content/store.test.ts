import { describe, expect, it } from 'vitest'
import { defineConfig } from '../../src/config/index.js'
import { resolveConfig } from '../../src/config/resolve.js'
import { ContentStore } from '../../src/content/store.js'
import { CopyInkError } from '../../src/core/errors.js'
import { memoryFs } from '../../src/core/fs.js'

const config = resolveConfig(
  defineConfig({
    contentDir: 'content',
    defaultLocale: 'en',
    locales: ['en', 'de'],
    backend: { type: 'github', repo: 'Richard-Sen27/copy-ink' },
    collections: {
      posts: {
        label: 'Blog posts',
        path: '_collections/posts',
        slugFrom: 'title',
        orderBy: { field: 'date', direction: 'desc' },
        fields: {
          title: { type: 'text', required: true },
          date: { type: 'date', required: true },
        },
      },
    },
  }),
).config

const rootModeFiles = {
  'site/content/_index.yml': 'heroTitle: "Hello!"\n',
  'site/content/contact.yml': 'heroTitle: "Contact"\n',
  'site/content/_global.yml': 'companyName: "Acme"\n',
  'site/content/about/_index.yml': 'heroTitle: "About us"\n',
  'site/content/de/_index.yml': 'heroTitle: "Hallo!"\n',
  'site/content/_collections/posts/hello-world.yml':
    'title: "Hello world"\ndate: "2026-01-02"\n',
  'site/content/_collections/posts/second.yml':
    'title: "Second"\ndate: "2026-02-02"\n_draft: true\n',
  'site/public/content/about/hero.png': 'binary',
}

const store = (files: Record<string, string> = rootModeFiles): ContentStore =>
  new ContentStore({ root: 'site', config, fs: memoryFs(files), cache: false })

describe('ContentStore layout', () => {
  it('detects root mode', () => {
    expect(store().layout).toBe('root')
  })

  it('detects foldered mode', () => {
    const s = store({ 'site/content/en/_index.yml': 'a: 1\n', 'site/content/de/_index.yml': 'a: 2\n' })
    expect(s.layout).toBe('foldered')
    expect(s.localeRoot('en')).toBe('site/content/en')
  })

  it('keeps the default locale at the content root in root mode', () => {
    expect(store().localeRoot('en')).toBe('site/content')
    expect(store().localeRoot('de')).toBe('site/content/de')
  })
})

describe('ContentStore.read', () => {
  it('reads the root index', () => {
    expect(store().read('', 'en')).toMatchObject({
      scope: '',
      locale: 'en',
      path: 'site/content/_index.yml',
      data: { heroTitle: 'Hello!' },
    })
  })

  it('reads a flat page', () => {
    expect(store().read('contact', 'en')?.data).toEqual({ heroTitle: 'Contact' })
  })

  it('reads a nested page', () => {
    expect(store().read('about', 'en')?.data).toEqual({ heroTitle: 'About us' })
  })

  it('reads the global scope', () => {
    expect(store().read('_global', 'en')?.data).toEqual({ companyName: 'Acme' })
  })

  it('returns null for a missing scope', () => {
    expect(store().read('nope', 'en')).toBeNull()
  })
})

describe('ContentStore.readWithFallback', () => {
  it('prefers the requested locale', () => {
    expect(store().readWithFallback('', 'de')?.data).toEqual({ heroTitle: 'Hallo!' })
  })

  it('falls back to the default locale', () => {
    const result = store().readWithFallback('contact', 'de')
    expect(result?.locale).toBe('en')
    expect(result?.data).toEqual({ heroTitle: 'Contact' })
  })

  it('returns null when localeFallback is empty', () => {
    const strict = resolveConfig(
      defineConfig({
        defaultLocale: 'en',
        locales: ['en', 'de'],
        localeFallback: 'empty',
        backend: { type: 'local' },
      }),
    ).config

    const s = new ContentStore({
      root: 'site',
      config: strict,
      fs: memoryFs(rootModeFiles),
      cache: false,
    })
    expect(s.readWithFallback('contact', 'de')).toBeNull()
  })
})

describe('ContentStore collections', () => {
  it('lists items including drafts', () => {
    expect(
      store()
        .listCollectionItems('posts', 'en')
        .map((i) => ({ slug: i.slug, draft: i.draft })),
    ).toEqual([
      { slug: 'hello-world', draft: false },
      { slug: 'second', draft: true },
    ])
  })

  it('reads one item', () => {
    expect(store().readCollectionItem('posts', 'hello-world', 'en')?.data).toMatchObject({
      title: 'Hello world',
    })
  })

  it('falls back to the default locale for an untranslated item', () => {
    expect(store().readCollectionItemWithFallback('posts', 'hello-world', 'de')?.locale).toBe('en')
  })

  it('throws for an undeclared collection', () => {
    expect(() => store().listCollectionItems('nope', 'en')).toThrow(CopyInkError)
    expect(() => store().listCollectionItems('nope', 'en')).toThrow(/not declared in config/)
  })

  it('ignores underscore-prefixed files', () => {
    const s = store({
      ...rootModeFiles,
      'site/content/_collections/posts/_template.yml': 'title: "T"\n',
    })
    expect(s.listCollectionItems('posts', 'en').map((i) => i.slug)).not.toContain('_template')
  })
})

describe('ContentStore mirrors', () => {
  it('maps a scope to its public mirror', () => {
    expect(store().mirrorFor('about', 'en')).toBe('content/about')
    expect(store().mirrorFor('about', 'de')).toBe('content/de/about')
  })

  it('maps a collection item to its own mirror', () => {
    expect(store().collectionMirrorFor('posts', 'hello-world', 'en')).toBe(
      'content/_collections/posts/hello-world',
    )
  })

  it('probes the public directory for an image', () => {
    expect(store().imageExists('content/about/hero.png')).toBe(true)
    expect(store().imageExists('content/about/missing.png')).toBe(false)
  })
})

describe('ContentStore locales', () => {
  it('rejects an undeclared locale', () => {
    expect(() => store().assertLocale('fr')).toThrow(/not declared in config/)
    expect(() => store().assertLocale('de')).not.toThrow()
  })
})

describe('ContentStore caching', () => {
  it('re-reads on every call when caching is off', () => {
    const fs = memoryFs(rootModeFiles)
    const s = new ContentStore({ root: 'site', config, fs, cache: false })

    expect(s.read('contact', 'en')?.data).toEqual({ heroTitle: 'Contact' })
    fs.writeFile('site/content/contact.yml', 'heroTitle: "Changed"\n')
    expect(s.read('contact', 'en')?.data).toEqual({ heroTitle: 'Changed' })
  })

  it('serves from cache until invalidated', () => {
    const fs = memoryFs(rootModeFiles)
    const s = new ContentStore({ root: 'site', config, fs, cache: true })

    expect(s.read('contact', 'en')?.data).toEqual({ heroTitle: 'Contact' })
    fs.writeFile('site/content/contact.yml', 'heroTitle: "Changed"\n')
    expect(s.read('contact', 'en')?.data).toEqual({ heroTitle: 'Contact' })

    s.invalidate()
    expect(s.read('contact', 'en')?.data).toEqual({ heroTitle: 'Changed' })
  })
})

describe('ContentStore field-level fallback', () => {
  const files = {
    ...rootModeFiles,
    'site/content/contact.yml':
      'title: "Contact"\nhero:\n  a: "A"\n  b: "B"\nempty: "x"\nblank: "x"\nimg:\n  _type: image\n  src: a.png\n  alt: en\n_locked:\n  - title\n',
    'site/content/de/contact.yml':
      'hero:\n  a: "Ä"\nempty: ""\nblank:\nimg:\n  _type: image\n  src: b.png\n',
    'site/content/de/_collections/posts/second.yml': 'title: "Zweiter"\n',
  }

  it('fills only what the translation leaves out', () => {
    const result = store(files).readWithFallback('contact', 'de')

    expect(result?.data).toEqual({
      title: 'Contact',
      hero: { a: 'Ä', b: 'B' },
      empty: '',
      blank: 'x',
      img: { _type: 'image', src: 'b.png' },
      _locked: ['title'],
    })
    expect(result?.own).not.toHaveProperty('title')
  })

  it('keeps a translated draft a draft until the translation says otherwise', () => {
    expect(store(files).readCollectionItemWithFallback('posts', 'second', 'de')).toMatchObject({
      draft: true,
      locale: 'de',
      data: { title: 'Zweiter', date: '2026-02-02' },
    })

    const published = store({
      ...files,
      'site/content/de/_collections/posts/second.yml': '_draft: false\n',
    })
    expect(published.readCollectionItemWithFallback('posts', 'second', 'de')?.draft).toBe(false)
  })

  it('lists untranslated items alongside translated ones', () => {
    const items = store(files).listCollectionItemsWithFallback('posts', 'de')
    expect(items.map((i) => [i.slug, i.locale])).toEqual([
      ['hello-world', 'en'],
      ['second', 'de'],
    ])
  })
})

describe('ContentStore single reads', () => {
  it('is not taken down by a broken neighbour', () => {
    const s = store({ ...rootModeFiles, 'site/content/_collections/posts/bad.yml': 'a: "x\n' })
    expect(s.readCollectionItem('posts', 'hello-world', 'en')?.slug).toBe('hello-world')
  })

  it('cannot be pointed outside the collection', () => {
    expect(store().readCollectionItem('posts', '../../contact', 'en')).toBeNull()
  })
})

describe('ContentStore.listScopes', () => {
  const scopes = (files: Record<string, string>, s = store(files)) => s.listScopes('en').map((e) => e.scope)

  it('skips the locale folder, not every folder that shares its name', () => {
    const found = scopes({ ...rootModeFiles, 'site/content/shipping/de.yml': 'a: 1\n', 'site/content/shipping/de/_index.yml': 'a: 1\n' })
    expect(found).toContain('shipping/de')
    expect(found).not.toContain('de')
  })

  it('does not list a collection kept outside _collections as pages', () => {
    const outside = resolveConfig(
      defineConfig({
        backend: { type: 'local' },
        collections: { news: { path: 'news', slugFrom: 'title', fields: { title: { type: 'text' } } } },
      }),
    ).config
    const files = { 'site/content/_index.yml': 'a: 1\n', 'site/content/news/a.yml': 'title: x\n' }

    expect(
      scopes(files, new ContentStore({ root: 'site', config: outside, fs: memoryFs(files), cache: false })),
    ).toEqual([''])
  })
})
