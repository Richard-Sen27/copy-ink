import { afterEach, describe, expect, it } from 'vitest'
import { getCopy, getItem, getList, getSlugs } from '../../src/server/api.js'
import { generateMetadata, getMetadata } from '../../src/server/metadata.js'
import { resetRuntime } from '../../src/server/runtime.js'
import { createTestRuntime } from '../helpers/runtime.js'

afterEach(() => resetRuntime())

describe('getCopy', () => {
  it('reads the current route', async () => {
    createTestRuntime({ path: '/about' })
    const copy = await getCopy()

    expect(copy.scope).toBe('about')
    expect(copy.get('heroTitle')).toBe('About us')
  })

  it('reads an absolute scope', async () => {
    createTestRuntime({ path: '/about' })
    expect((await getCopy({ scope: '_global' })).get('companyName')).toBe('Acme Ltd')
  })

  it('reads a dot path and through a typed node', async () => {
    createTestRuntime({ path: '/about' })
    const copy = await getCopy()

    expect(copy.get('aboutImg.alt')).toBe('The team')
    expect(copy.raw('aboutImg')).toMatchObject({ _type: 'image' })
  })

  it('returns an empty string for a missing field', async () => {
    createTestRuntime({ path: '/about' })
    const copy = await getCopy()

    expect(copy.get('nope')).toBe('')
    expect(copy.has('nope')).toBe(false)
    expect(copy.raw('nope')).toBeUndefined()
  })

  it('coerces numbers and booleans', async () => {
    createTestRuntime({ path: '/', files: { 'site/content/_index.yml': 'count: 3\nlive: true\n' } })
    const copy = await getCopy()

    expect(copy.get('count')).toBe('3')
    expect(copy.get('live')).toBe('true')
  })

  it('honours an explicit locale and falls back', async () => {
    createTestRuntime({ path: '/' })
    expect((await getCopy({ locale: 'de' })).get('heroTitle')).toBe('Hallo!')
    expect((await getCopy({ locale: 'de', scope: 'about' })).get('heroTitle')).toBe('About us')
  })

  it('exposes the whole document', async () => {
    createTestRuntime({ path: '/' })
    expect(Object.keys((await getCopy()).all())).toContain('hero')
  })
})

describe('getItem and getList', () => {
  it('reads one item', async () => {
    createTestRuntime({ path: '/blog/hello-world' })
    expect((await getItem('posts', 'hello-world'))?.data.title).toBe('Hello world')
  })

  it('returns null for an unknown slug', async () => {
    createTestRuntime({ path: '/blog/ghost' })
    expect(await getItem('posts', 'ghost')).toBeNull()
  })

  it('lists visible items in the configured order', async () => {
    createTestRuntime({ path: '/blog' })
    expect((await getList('posts')).map((item) => item.slug)).toEqual(['second', 'hello-world'])
  })

  it('hides drafts by default and can include them', async () => {
    createTestRuntime({ path: '/blog' })

    expect((await getList('posts')).map((item) => item.slug)).not.toContain('hidden')
    expect((await getList('posts', { includeDrafts: true })).map((item) => item.slug)).toContain('hidden')
  })

  it('supports limit and filter', async () => {
    createTestRuntime({ path: '/blog' })

    expect(await getList('posts', { limit: 1 })).toHaveLength(1)
    expect(await getList('posts', { filter: (item) => item.slug === 'second' })).toHaveLength(1)
  })

  it('gives slugs for generateStaticParams', async () => {
    createTestRuntime({ path: '/blog' })
    expect(await getSlugs('posts')).toEqual(['second', 'hello-world'])
  })
})

describe('getMetadata', () => {
  it('reads the reserved meta block', async () => {
    createTestRuntime({
      path: '/about',
      files: {
        'site/content/about/_index.yml':
          'meta:\n  title: "About us"\n  description: "Who we are."\nheroTitle: "About us"\n',
      },
    })

    expect(await getMetadata()).toEqual({
      title: 'About us',
      description: 'Who we are.',
      openGraph: { title: 'About us', description: 'Who we are.' },
    })
  })

  it('returns nothing when the page declares no meta', async () => {
    createTestRuntime({ path: '/about' })
    expect(await getMetadata()).toEqual({})
  })

  it('ignores a meta value that is not a mapping', async () => {
    createTestRuntime({ path: '/', files: { 'site/content/_index.yml': 'meta: "just a string"\n' } })
    expect(await getMetadata()).toEqual({})
  })

  it('is re-exportable as a page generateMetadata', async () => {
    createTestRuntime({
      path: '/contact',
      files: { 'site/content/contact.yml': 'meta:\n  title: "Contact"\n' },
    })

    expect(await generateMetadata()).toMatchObject({ title: 'Contact' })
  })

  it('reads another scope on request', async () => {
    createTestRuntime({
      path: '/',
      files: { 'site/content/contact.yml': 'meta:\n  title: "Contact"\n' },
    })

    expect(await getMetadata({ scope: 'contact' })).toMatchObject({ title: 'Contact' })
  })
})
