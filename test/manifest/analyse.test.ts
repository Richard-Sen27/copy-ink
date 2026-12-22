import { describe, expect, it } from 'vitest'
import { resolveConfig } from '../../src/config/resolve.js'
import { ContentStore } from '../../src/content/store.js'
import { memoryFs } from '../../src/core/fs.js'
import {
  analyseContent,
  analyseDeadKeys,
  analyseLocaleCollisions,
  analyseLocaleParity,
  analyseMissingKeys,
} from '../../src/manifest/analyse.js'
import { buildManifest } from '../../src/manifest/build.js'
import { generateTypes } from '../../src/manifest/codegen.js'
import type { Manifest } from '../../src/manifest/types.js'
import { baseConfig, defaultFiles } from '../helpers/runtime.js'

const config = resolveConfig(baseConfig).config

function setup(files: Record<string, string> = {}, manifest?: Manifest) {
  const fs = memoryFs({ ...defaultFiles, ...files })
  const store = new ContentStore({ root: 'site', config, fs, cache: false })
  const built = manifest ?? buildManifest({ root: 'site', fs }).manifest
  return { fs, store, config, manifest: built, options: { manifest: built, store, config } }
}

const manifestOf = (entries: Manifest['entries']): Manifest => ({
  version: 1,
  generatedFrom: 'app',
  entries,
  collectionRoutes: [],
})

const entry = (over: Partial<Manifest['entries'][number]> = {}): Manifest['entries'][number] => ({
  component: 'Copy',
  field: 'heroTitle',
  scope: 'about',
  scopeSource: 'route',
  collection: null,
  item: null,
  locale: null,
  file: 'app/about/page.tsx',
  line: 1,
  column: 1,
  ...over,
})

describe('analyseMissingKeys', () => {
  it('accepts a field present in the default locale', () => {
    const { options } = setup({}, manifestOf([entry()]))
    expect(analyseMissingKeys(options)).toEqual([])
  })

  it('reports a field defined in no locale', () => {
    const { options } = setup({}, manifestOf([entry({ field: 'ghost' })]))
    const issues = analyseMissingKeys(options)

    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code: 'missing-key', severity: 'error', line: 1 })
    expect(issues[0]?.hint).toContain('content/about/_index.yml')
  })

  it('reports each missing field once, however many usages there are', () => {
    const { options } = setup(
      {},
      manifestOf([entry({ field: 'ghost' }), entry({ field: 'ghost', line: 9 })]),
    )

    expect(analyseMissingKeys(options)).toHaveLength(1)
  })

  it('checks a pinned locale, and the default one only if it falls back', () => {
    const { options } = setup(
      {},
      manifestOf([entry({ scope: '', field: 'hero.subtitle', locale: 'de' })]),
    )
    const strict = { ...options, config: { ...config, localeFallback: 'empty' as const } }

    expect(analyseMissingKeys(options)).toEqual([])
    expect(analyseMissingKeys(strict)[0]).toMatchObject({ code: 'missing-key' })
  })

  it('does not call keys missing from a file it cannot read', () => {
    const { options } = setup({ 'site/content/contact.yml': 'a: "x\n' }, manifestOf([entry({ scope: 'contact' })]))
    expect(analyseMissingKeys(options)).toEqual([])
  })

  it('checks collection fields against the schema', () => {
    const { options } = setup(
      {},
      manifestOf([
        entry({ scope: null, scopeSource: 'collection', collection: 'posts', field: 'title' }),
        entry({ scope: null, scopeSource: 'collection', collection: 'posts', field: 'nope' }),
      ]),
    )

    const issues = analyseMissingKeys(options)
    expect(issues).toHaveLength(1)
    expect(issues[0]?.code).toBe('unknown-collection-field')
  })

  it('reports an undeclared collection', () => {
    const { options } = setup(
      {},
      manifestOf([entry({ scope: null, scopeSource: 'collection', collection: 'ghosts', field: 'x' })]),
    )

    expect(analyseMissingKeys(options)[0]?.code).toBe('unknown-collection')
  })
})

describe('analyseDeadKeys', () => {
  it('reports a key nothing references', () => {
    const { options } = setup({}, manifestOf([entry({ scope: 'about', field: 'heroTitle' })]))
    const codes = analyseDeadKeys(options).map((issue) => issue.message)

    expect(codes.some((message) => message.includes('aboutImg'))).toBe(true)
    expect(codes.some((message) => message.includes('"heroTitle" in site/content/about'))).toBe(false)
  })

  it('never reports the reserved meta block', () => {
    const { options } = setup(
      { 'site/content/about/_index.yml': 'meta:\n  title: "About"\nheroTitle: "About us"\n' },
      manifestOf([entry()]),
    )

    expect(analyseDeadKeys(options).some((issue) => issue.message.includes('meta'))).toBe(false)
  })

  it('warns that results are unreliable when a usage cannot be resolved', () => {
    const { options } = setup(
      {},
      manifestOf([entry({ scope: null, scopeSource: 'unknown', file: 'app/layout.tsx' })]),
    )

    expect(analyseDeadKeys(options)[0]?.hint).toContain('false positive')
  })
})

describe('analyseDeadKeys and other ways to read a key', () => {
  const page = (body: string) => ({
    'site/content/about/_index.yml':
      'heroTitle: "x"\nnav:\n  home: "x"\nimg:\n  _type: image\n  src: a.png\n  alt: x\nunused: "x"\n',
    'site/content/contact.yml': 'heroTitle: "x"\n',
    'site/app/about/page.tsx': `import { getCopy } from 'copy-ink/server'\nimport { Copy } from 'copy-ink'\n${body}\n`,
  })
  const dead = (body: string, scope = 'about') =>
    analyseDeadKeys(setup(page(body)).options)
      .filter((issue) => issue.file?.includes(scope))
      .map((issue) => /"([^"]+)"/.exec(issue.message)![1])

  it('counts get, raw and has on a getCopy reader', () => {
    expect(dead("const c = await getCopy({ scope: 'about' }); c.get('heroTitle'); c.raw('nav')")).toEqual([
      'img',
      'unused',
    ])
  })

  it('keeps a reader to its own scope', () => {
    expect(dead("const c = await getCopy({ scope: 'about' }); c.get('heroTitle')", 'contact')).toEqual(['heroTitle'])
  })

  it('resolves a reader with no scope to the route, and an inline one too', () => {
    expect(dead("const c = await getCopy(); c.get('heroTitle'); (await getCopy()).get('unused')")).toEqual([
      'nav.home',
      'img',
    ])
  })

  it('counts a reader it cannot place for every scope', () => {
    expect(dead("export const f = (copy) => copy.get('heroTitle')", 'contact')).toEqual([])
  })

  it('trusts nothing as dead once a page is read whole or by a computed key', () => {
    expect(dead('const c = await getCopy(); c.all()')).toEqual([])
    expect(dead('const c = await getCopy(); c.get(key)')).toEqual([])
  })

  it('takes a partly computed key for what it could spell', () => {
    expect(dead('const c = await getCopy(); c.get(`nav.${key}`)')).toEqual(['heroTitle', 'img', 'unused'])
    expect(dead('export const f = (c) => c.get(`${key}.home`)')).toEqual(['heroTitle', 'img', 'unused'])
  })

  it('follows a reader into a helper that takes the key', () => {
    expect(dead("const c = await getCopy(); list<Link>(c, 'nav')")).toEqual(['heroTitle', 'img', 'unused'])
  })

  it('counts a part of a typed node as a use of the node', () => {
    expect(dead('export default () => <Copy field="img.alt" />')).not.toContain('img')
  })
})

describe('analyseContent', () => {
  it('reports naming violations with the file they came from', () => {
    const { options } = setup({ 'site/content/contact.yml': 'Hero_Title: "x"\n' })
    const issues = analyseContent(options)

    expect(issues[0]).toMatchObject({ code: 'not-camel-case', file: 'content/contact.yml' })
  })

  it('checks collection item files too', () => {
    const { options } = setup({
      'site/content/_collections/posts/bad.yml': 'Some_Key: "x"\n',
    })

    expect(analyseContent(options).some((issue) => issue.file?.includes('posts/bad.yml'))).toBe(true)
  })
})

describe('analyseLocaleCollisions', () => {
  it('flags an app route whose first segment is a locale', () => {
    const { options } = setup({}, manifestOf([entry({ scope: 'de/impressum', file: 'app/de/impressum/page.tsx' })]))
    const issues = analyseLocaleCollisions(options)

    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code: 'locale-collision', severity: 'error' })
    expect(issues[0]?.hint).toContain('migrate --locale-folders')
  })

  it('does not flag a locale content folder, which is not a route', () => {
    const { options } = setup({}, manifestOf([entry({ scope: 'about' })]))
    expect(analyseLocaleCollisions(options)).toEqual([])
  })

  it('is silent in foldered mode, where the ambiguity cannot arise', () => {
    const fs = memoryFs({
      'site/content/en/_index.yml': 'a: 1\n',
      'site/content/de/_index.yml': 'a: 2\n',
    })
    const store = new ContentStore({ root: 'site', config, fs, cache: false })

    expect(
      analyseLocaleCollisions({
        store,
        config,
        manifest: manifestOf([entry({ scope: 'de/impressum' })]),
      }),
    ).toEqual([])
  })
})

describe('analyseLocaleParity', () => {
  it('warns when a key is missing from a non-default locale', () => {
    const { options } = setup()
    const issues = analyseLocaleParity(options)

    const subtitle = issues.find((issue) => issue.message.includes('hero.subtitle'))
    expect(subtitle?.severity).toBe('warning')
    expect(subtitle?.hint).toContain('Falls back to en')
  })

  it('errors when a key is absent from the default locale too', () => {
    const { options } = setup({ 'site/content/de/_index.yml': 'heroTitle: "Hallo!"\nonlyDe: "x"\n' })
    const issues = analyseLocaleParity(options)

    const onlyDe = issues.find((issue) => issue.message.includes('onlyDe'))
    expect(onlyDe?.severity).toBe('error')
    expect(onlyDe?.hint).toContain('nothing to fall back to')
  })

  it('warns when a collection slug diverges between locales', () => {
    const { options } = setup()
    expect(
      analyseLocaleParity(options).some((issue) => issue.code === 'collection-slug-parity'),
    ).toBe(true)
  })

  it('is silent for a single-locale site', () => {
    const single = resolveConfig({ ...baseConfig, locales: ['en'] }).config
    const fs = memoryFs(defaultFiles)

    expect(
      analyseLocaleParity({
        store: new ContentStore({ root: 'site', config: single, fs, cache: false }),
        config: single,
      }),
    ).toEqual([])
  })
})

describe('a list read with <Copy.Each>', () => {
  const files = {
    'site/content/about/_index.yml': 'team:\n  - name: "Ada"\n    role: "CTO"\nunused: [a]\n',
    'site/app/about/page.tsx': `import { Copy } from 'copy-ink'
      export default () => <>
        <Copy.Each field="team">{(entry) => <p><Copy.Image node={entry.photo} />{entry.name}<Copy field="roleLabel" /></p>}</Copy.Each>
        <Copy.Each field="links">{(link) => link.label}</Copy.Each>
      </>`,
  }

  it('counts as a use of the list, and of the fields inside it', () => {
    const { options } = setup(files)

    expect(analyseDeadKeys(options).map((found) => found.message).join()).not.toContain('"team')
    expect(analyseDeadKeys(options).map((found) => found.message).join()).toContain('"unused"')
    expect(analyseMissingKeys(options).map((found) => found.message.split(' ')[0])).toEqual([
      '"roleLabel"',
      '"links"',
    ])
  })
})

describe('generateTypes', () => {
  it('emits suggestion unions for fields, scopes, collections and locales', () => {
    const { options } = setup(
      {},
      manifestOf([entry(), entry({ scope: '', field: 'hero.subtitle' })]),
    )

    const output = generateTypes(options)

    expect(output).toContain("declare module 'copy-ink'")
    expect(output).toContain("'hero.subtitle'")
    expect(output).toContain("collections: 'posts'")
    expect(output).toContain("locales: 'de' | 'en'")
    expect(output).toContain('readonly title: string')
    expect(output).toContain('readonly cover?: ImageNode')
    expect(output).toContain("readonly status?: 'draft' | 'live'")
  })

  it('offers keys that exist in YAML even when nothing reads them yet', () => {
    const { options } = setup({}, manifestOf([]))
    expect(generateTypes(options)).toContain("'companyName'")
  })

  it('types lists, multi-selects and the fields declared for pages', () => {
    const { config: typed } = resolveConfig({
      ...baseConfig,
      collections: {
        posts: {
          path: '_collections/posts',
          slugFrom: 'title',
          fields: {
            title: { type: 'text', required: true },
            tags: { type: 'select', options: ['a', { label: 'B', value: 'b' }], multiple: true },
          },
        },
      },
      pages: {
        '/about/': {
          fields: {
            'nav.links': {
              type: 'list',
              required: true,
              of: { fields: { label: { type: 'text', required: true }, icon: { type: 'image' } } },
            },
          },
        },
        '': { fields: { years: { type: 'list', of: { type: 'number' } } } },
        bare: { label: 'Only named' },
      },
    })
    const { store } = setup()
    const output = generateTypes({ manifest: manifestOf([]), store, config: typed })

    expect(output).toContain("readonly tags?: readonly ('a' | 'b')[]")
    expect(output).toContain('interface CopyInkPageData {')
    expect(output).toContain('readonly about: {')
    expect(output).toContain(
      "readonly 'nav.links': readonly { readonly label: string; readonly icon?: ImageNode }[]",
    )
    expect(output).toContain("readonly '': {")
    expect(output).toContain('readonly years?: readonly (number)[]')

    expect(output.split('\n').find((line) => line.includes('fields:'))).toContain("'nav.links'")
    expect(output.split('\n').find((line) => line.includes('scopes:'))).toContain("'bare'")
  })

  it('never emits meta as a field', () => {
    const { options } = setup(
      { 'site/content/_index.yml': 'meta:\n  title: "x"\nheroTitle: "y"\n' },
      manifestOf([]),
    )

    const fieldsLine = generateTypes(options)
      .split('\n')
      .find((line) => line.includes('fields:'))!

    expect(fieldsLine).not.toContain("'meta")
  })
})
