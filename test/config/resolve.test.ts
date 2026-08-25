import { describe, expect, it } from 'vitest'
import { defineConfig } from '../../src/config/index.js'
import { resolveConfig, validateConfig } from '../../src/config/resolve.js'
import { CopyInkError } from '../../src/core/errors.js'

const minimal = defineConfig({ backend: { type: 'local' } })

const codesOf = (config: Parameters<typeof validateConfig>[0]): string[] =>
  validateConfig(config).map((i) => i.code)

describe('defineConfig', () => {
  it('is an identity that preserves literal types', () => {
    const config = defineConfig({ defaultLocale: 'en', locales: ['en', 'de'] })
    expect(config.defaultLocale).toBe('en')
  })
})

describe('resolveConfig defaults', () => {
  it('applies every documented default', () => {
    const { config } = resolveConfig(minimal)

    expect(config).toMatchObject({
      contentDir: 'content',
      publicDir: 'public',
      imageMirror: 'content',
      defaultLocale: 'en',
      locales: ['en'],
      autoMetadata: false,
      missingField: 'empty',
      localeFallback: 'default',
      apiPath: '/api/copy-ink',
      adminPath: '/admin',
    })
    expect(config.backend).toMatchObject({ type: 'local', branch: 'main', strategy: 'direct' })
    expect(config.images).toMatchObject({ allowedHosts: [], maxUploadBytes: 8 * 1024 * 1024 })
  })

  it('normalises directory and route inputs', () => {
    const { config } = resolveConfig(
      defineConfig({
        contentDir: './content/',
        publicDir: '/public/',
        apiPath: 'api/ci/',
        adminPath: '/editor/',
        backend: { type: 'local' },
      }),
    )

    expect(config.contentDir).toBe('content')
    expect(config.publicDir).toBe('public')
    expect(config.apiPath).toBe('/api/ci')
    expect(config.adminPath).toBe('/editor')
  })

  it('derives a collection label from its name', () => {
    const { config } = resolveConfig(
      defineConfig({
        backend: { type: 'local' },
        collections: {
          caseStudies: {
            path: '_collections/caseStudies',
            slugFrom: 'title',
            fields: { title: { type: 'text' } },
          },
        },
      }),
    )

    expect(config.collections.caseStudies?.label).toBe('Case studies')
  })
})

describe('validateConfig', () => {
  it('accepts the spec example', () => {
    expect(
      validateConfig(
        defineConfig({
          contentDir: 'content',
          defaultLocale: 'en',
          locales: ['en', 'de', 'fr'],
          autoMetadata: false,
          missingField: 'empty',
          localeFallback: 'default',
          images: { allowedHosts: ['cdn.example.com'] },
          auth: { provider: 'github', allowlist: ['client@example.com'] },
          backend: { type: 'github', repo: 'org/site', branch: 'main', strategy: 'direct' },
          collections: {
            posts: {
              label: 'Blog posts',
              path: '_collections/posts',
              slugFrom: 'title',
              orderBy: { field: 'date', direction: 'desc' },
              fields: {
                title: { type: 'text', required: true },
                date: { type: 'date', required: true },
                cover: { type: 'image' },
                excerpt: { type: 'text' },
                body: { type: 'richtext' },
              },
            },
          },
        }),
      ),
    ).toEqual([])
  })

  it('rejects a defaultLocale missing from locales', () => {
    expect(codesOf({ defaultLocale: 'de', locales: ['en', 'fr'] })).toContain('default-locale')
  })

  it('rejects duplicate locales', () => {
    expect(codesOf({ locales: ['en', 'en'] })).toContain('locale-duplicate')
  })

  it('rejects a host with a protocol or path', () => {
    expect(codesOf({ images: { allowedHosts: ['https://cdn.example.com'] } })).toContain('image-host')
    expect(codesOf({ images: { allowedHosts: ['cdn.example.com/x'] } })).toContain('image-host')
    expect(codesOf({ images: { allowedHosts: ['*.example.com'] } })).toEqual([])
  })

  it('requires a repo for the GitHub backend', () => {
    expect(codesOf({ backend: { type: 'github' } })).toContain('backend-repo')
    expect(codesOf({ backend: { type: 'github', repo: 'not-a-slug' } })).toContain('backend-repo')
  })

  it('rejects the v2 branch strategy', () => {
    expect(
      codesOf({ backend: { type: 'github', repo: 'a/b', strategy: 'branch' as 'direct' } }),
    ).toContain('backend-strategy')
  })

  it('warns rather than fails on an empty allowlist', () => {
    const issues = validateConfig({ auth: { provider: 'github', allowlist: [] } })
    const warning = issues.find((i) => i.code === 'auth-allowlist-empty')
    expect(warning?.severity).toBe('warning')
  })

  const collection = (over: Record<string, unknown> = {}) =>
    ({
      backend: { type: 'local' as const },
      collections: {
        posts: {
          path: '_collections/posts',
          slugFrom: 'title',
          fields: { title: { type: 'text' as const } },
          ...over,
        },
      },
    })

  it('rejects a slugFrom that is not a declared field', () => {
    expect(codesOf(collection({ slugFrom: 'nope' }))).toContain('collection-slug-from')
  })

  it('rejects an orderBy field that is not declared', () => {
    expect(codesOf(collection({ orderBy: { field: 'nope', direction: 'asc' } }))).toContain(
      'collection-order-by',
    )
  })

  it('rejects a path escaping the content root', () => {
    expect(codesOf(collection({ path: '../../etc' }))).toContain('collection-path-escape')
  })

  it('rejects reserved and malformed field names', () => {
    expect(
      codesOf(collection({ fields: { meta: { type: 'text' } }, slugFrom: 'meta' })),
    ).toContain('reserved-key')
    expect(
      codesOf(collection({ fields: { _draft: { type: 'text' } }, slugFrom: '_draft' })),
    ).toContain('reserved-prefix')
    expect(
      codesOf(collection({ fields: { Some_Field: { type: 'text' } }, slugFrom: 'Some_Field' })),
    ).toContain('not-camel-case')
  })

  it('rejects a select without options', () => {
    expect(
      codesOf(collection({ fields: { title: { type: 'select', options: [] } } })),
    ).toContain('select-no-options')
  })

  it('rejects a collection with no fields', () => {
    expect(codesOf(collection({ fields: {} }))).toContain('collection-no-fields')
  })
})

describe('resolveConfig failure', () => {
  it('throws CONFIG_INVALID listing every error', () => {
    expect(() => resolveConfig({ defaultLocale: 'de', locales: ['en'] })).toThrow(CopyInkError)

    try {
      resolveConfig({ defaultLocale: 'de', locales: ['en'] })
    } catch (error) {
      expect((error as CopyInkError).code).toBe('CONFIG_INVALID')
      expect((error as CopyInkError).message).toContain('defaultLocale')
    }
  })

  it('returns warnings without throwing', () => {
    const { warnings } = resolveConfig({ auth: { provider: 'github', allowlist: [] } })
    expect(warnings.map((w) => w.code)).toEqual(['auth-allowlist-empty'])
  })
})
