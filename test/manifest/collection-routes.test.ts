import { describe, expect, it } from 'vitest'
import { resolveConfig } from '../../src/config/resolve.js'
import { memoryFs } from '../../src/core/fs.js'
import { buildManifest, collectionRoutes } from '../../src/manifest/build.js'
import type { ManifestEntry } from '../../src/manifest/types.js'
import { readCollectionRoutes } from '../../src/server/collection-routes.js'
import { baseConfig } from '../helpers/runtime.js'

const entry = (over: Partial<ManifestEntry>): ManifestEntry => ({
  component: 'Copy',
  field: 'title',
  scope: null,
  scopeSource: 'collection',
  collection: 'posts',
  item: null,
  locale: null,
  file: 'app/blog/[slug]/page.tsx',
  line: 1,
  column: 1,
  ...over,
})

describe('collectionRoutes', () => {
  it('finds the route that addresses one item', () => {
    expect(collectionRoutes([entry({})], 'app')).toEqual([
      { collection: 'posts', pattern: '/blog/[slug]' },
    ])
  })

  it('ignores the index route that only lists them', () => {
    expect(collectionRoutes([entry({ file: 'app/blog/page.tsx' })], 'app')).toEqual([])
  })

  it('prefers the shallowest of several item routes, stably', () => {
    const entries = [
      entry({ file: 'app/archive/blog/[slug]/page.tsx' }),
      entry({ file: 'app/blog/[slug]/page.tsx' }),
    ]

    expect(collectionRoutes(entries, 'app')[0]?.pattern).toBe('/blog/[slug]')
    expect(collectionRoutes([...entries].reverse(), 'app')[0]?.pattern).toBe('/blog/[slug]')
  })

  it('refuses a route with a second segment it could not fill', () => {
    expect(collectionRoutes([entry({ file: 'app/[year]/[slug]/page.tsx' })], 'app')).toEqual([])
  })

  it('has nothing to say without an app directory', () => {
    expect(collectionRoutes([entry({})], null)).toEqual([])
  })

  it('rides along on a real scan', () => {
    const fs = memoryFs({
      'site/app/blog/[slug]/page.tsx':
        "import { Copy } from 'copy-ink'\nexport default () => <Copy.Item collection=\"posts\" slug={s}><Copy field=\"title\" /></Copy.Item>\n",
    })

    expect(buildManifest({ root: 'site', fs }).manifest.collectionRoutes).toEqual([
      { collection: 'posts', pattern: '/blog/[slug]' },
    ])
  })
})

describe('readCollectionRoutes', () => {
  const config = resolveConfig(baseConfig).config

  const withManifest = (manifest: unknown) =>
    memoryFs({ 'site/.copy-ink/manifest.json': JSON.stringify(manifest) })

  it('reads what the scan wrote', () => {
    const fs = withManifest({ collectionRoutes: [{ collection: 'posts', pattern: '/blog/[slug]' }] })
    expect(readCollectionRoutes('site', fs, config)).toEqual({ posts: '/blog/[slug]' })
  })

  it('drops a collection the config no longer declares', () => {
    const fs = withManifest({ collectionRoutes: [{ collection: 'gone', pattern: '/x/[slug]' }] })
    expect(readCollectionRoutes('site', fs, config)).toEqual({})
  })

  it('lets the config override the scan', () => {
    const overridden = resolveConfig({
      ...baseConfig,
      collections: {
        posts: { ...baseConfig.collections!.posts!, route: '/journal/[slug]' },
      },
    }).config

    const fs = withManifest({ collectionRoutes: [{ collection: 'posts', pattern: '/blog/[slug]' }] })
    expect(readCollectionRoutes('site', fs, overridden)).toEqual({ posts: '/journal/[slug]' })
  })

  it('copes with a manifest that is missing, stale or half-written', () => {
    expect(readCollectionRoutes('site', memoryFs(), config)).toEqual({})
    expect(readCollectionRoutes('site', withManifest({ version: 1 }), config)).toEqual({})
    expect(
      readCollectionRoutes('site', memoryFs({ 'site/.copy-ink/manifest.json': '{ "col' }), config),
    ).toEqual({})
  })
})
