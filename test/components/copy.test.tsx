import { afterEach, describe, expect, it, vi } from 'vitest'
import { Copy } from '../../src/index.js'
import { CopyInkError } from '../../src/core/errors.js'
import { resetRuntime } from '../../src/server/runtime.js'
import { baseConfig, createTestRuntime, render } from '../helpers/runtime.js'

afterEach(() => resetRuntime())

describe('<Copy> in production', () => {
  it('emits the string and nothing else — no element, class or style', async () => {
    createTestRuntime({ path: '/' })
    expect(await render(<Copy field="heroTitle" />)).toBe('Hello!')
  })

  it('reads a dot path into a namespace', async () => {
    createTestRuntime({ path: '/' })
    expect(await render(<Copy field="hero.subtitle" />)).toBe('We make things.')
  })

  it('resolves the current route', async () => {
    createTestRuntime({ path: '/about' })
    expect(await render(<Copy field="heroTitle" />)).toBe('About us')
  })

  it('resolves a nested route', async () => {
    createTestRuntime({ path: '/contact' })
    expect(await render(<Copy field="heroTitle" />)).toBe('Contact')
  })

  it('reads an absolute scope while rendering another route', async () => {
    createTestRuntime({ path: '/contact' })
    expect(await render(<Copy field="heroTitle" scope="about" />)).toBe('About us')
  })

  it('reads the global scope', async () => {
    createTestRuntime({ path: '/contact' })
    expect(await render(<Copy field="companyName" scope="_global" />)).toBe('Acme Ltd')
  })

  it('strips route groups from the pathname', async () => {
    createTestRuntime({ path: '/(marketing)/about' })
    expect(await render(<Copy field="heroTitle" />)).toBe('About us')
  })

  it('resolves the locale from the path prefix', async () => {
    createTestRuntime({ path: '/de' })
    expect(await render(<Copy field="heroTitle" />)).toBe('Hallo!')
  })

  it('falls back to the default locale', async () => {
    createTestRuntime({ path: '/de/about' })
    expect(await render(<Copy field="heroTitle" />)).toBe('About us')
  })

  it('honours an explicit locale prop', async () => {
    createTestRuntime({ path: '/' })
    expect(await render(<Copy field="heroTitle" locale="de" />)).toBe('Hallo!')
  })
})

describe('<Copy> missing fields', () => {
  it('renders nothing by default', async () => {
    createTestRuntime({ path: '/' })
    expect(await render(<Copy field="nope" />)).toBe('')
  })

  it('renders the key when missingField is "key"', async () => {
    createTestRuntime({ path: '/', config: { ...baseConfig, missingField: 'key' } })
    expect(await render(<Copy field="nope" />)).toBe('nope')
  })

  // Errors are asserted by invoking the component directly: the streaming
  // renderer reports a thrown error out of band rather than rejecting.
  it('throws when missingField is "error"', async () => {
    createTestRuntime({ path: '/', config: { ...baseConfig, missingField: 'error' } })
    await expect(Copy({ field: 'nope' })).rejects.toThrow(/is missing from scope/)
  })

})

describe('<Copy> on a field that is not text', () => {
  const files = { 'site/content/_index.yml': 'tags: [a, b]\nhero:\n  title: "x"\n' }
  const cases = [
    ['/about', 'aboutImg'],
    ['/', 'tags'],
    ['/', 'hero'],
  ] as const

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it.each(cases)('tells the developer about it (%s %s)', async (path, field) => {
    createTestRuntime({ path, files })
    await expect(Copy({ field })).rejects.toThrow(CopyInkError)
  })

  it.each(cases)('never takes a live page down (%s %s)', async (path, field) => {
    vi.stubEnv('NODE_ENV', 'production')
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})

    for (const editing of [false, true]) {
      createTestRuntime({ path, files, editing })
      expect(await Copy({ field })).toBeNull()
    }
    expect(log.mock.calls[0]?.[1]).toContain(field)
  })
})

describe('<Copy> in editor mode', () => {
  it('wraps the value in an editing anchor', async () => {
    createTestRuntime({ path: '/', editing: true })
    const html = await render(<Copy field="heroTitle" />)

    expect(html).toContain('data-copy-field="heroTitle"')
    expect(html).toContain('data-copy-scope=""')
    expect(html).toContain('data-copy-locale="en"')
    expect(html).toContain('data-copy-kind="text"')
    expect(html).toContain('>Hello!<')
  })

  it('renders a labelled placeholder for an absent field', async () => {
    createTestRuntime({ path: '/', editing: true })
    const html = await render(<Copy field="promoBanner" />)

    expect(html).toContain('data-copy-empty="true"')
    expect(html).toContain('>promoBanner<')
  })

  it('marks a field locked by the document _locked list', async () => {
    createTestRuntime({ path: '/contact', editing: true })
    expect(await render(<Copy field="legalNotice" />)).toContain('data-copy-locked="true"')
  })

  it('records the mirror directory for uploads', async () => {
    createTestRuntime({ path: '/about', editing: true })
    expect(await render(<Copy field="heroTitle" />)).toContain('data-copy-mirror="content/about"')
  })

  it('records the requested locale, not the fallback source', async () => {
    createTestRuntime({ path: '/de/about', editing: true })
    const html = await render(<Copy field="heroTitle" />)
    expect(html).toContain('data-copy-locale="de"')
    expect(html).toContain('>About us<')
  })
})

describe('<Copy> on a value that is not there yet', () => {
  const files = { 'site/content/_index.yml': 'heroTitle:\n' }

  it('treats an empty key as missing rather than failing the page', async () => {
    createTestRuntime({ path: '/', files })
    expect(await render(<Copy field="heroTitle" />)).toBe('')

    createTestRuntime({ path: '/', files, editing: true })
    expect(await render(<Copy field="heroTitle" />)).toContain('data-copy-empty="true"')
  })

  it('does not find object internals', async () => {
    createTestRuntime({ path: '/' })
    expect(await render(<Copy field="constructor" />)).toBe('')
  })
})

describe('<Copy> on a partly translated page', () => {
  const files = { 'site/content/de/_index.yml': 'hero:\n  cta: "Los"\n' }

  it('falls back for the one field, not the whole file', async () => {
    createTestRuntime({ path: '/de', files })
    expect(await render(<Copy field="hero.subtitle" />)).toBe('We make things.')
    expect(await render(<Copy field="hero.cta" />)).toBe('Los')
  })

  it('marks only what came from the fallback, and only for an editor', async () => {
    createTestRuntime({ path: '/de', files, editing: true })
    expect(await render(<Copy field="heroTitle" />)).toContain('data-copy-fallback="en"')
    expect(await render(<Copy field="hero.cta" />)).not.toContain('data-copy-fallback')
  })

  it('renders nothing for it when localeFallback is empty', async () => {
    createTestRuntime({ path: '/de', files, config: { ...baseConfig, localeFallback: 'empty' } })
    expect(await render(<Copy field="heroTitle" />)).toBe('')
  })

  it('finds the content of a route with an umlaut', async () => {
    createTestRuntime({ path: '/%C3%BCber-uns', files: { 'site/content/über-uns.yml': 'heroTitle: "Wir"\n' } })
    expect(await render(<Copy field="heroTitle" />)).toBe('Wir')
  })
})
