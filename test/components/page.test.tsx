import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Copy, useCopy } from '../../src/index.js'
import { CopyProvider } from '../../src/server/provider.js'
import { getCopy, getList } from '../../src/server/api.js'
import { setCopyLocale } from '../../src/server/request-defaults.js'
import { getRuntime, resetRuntime } from '../../src/server/runtime.js'
import { createTestRuntime, render } from '../helpers/runtime.js'

// React only remembers `cache()` inside a server render, which the renderer
// used here is not. This stands in for one request; `test:app` has real ones.
const request = vi.hoisted(() => ({ memo: new Map<unknown, unknown>() }))
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  cache: (make: () => unknown) => () => {
    if (!request.memo.has(make)) request.memo.set(make, make())
    return request.memo.get(make)
  },
}))

beforeEach(() => request.memo.clear())
afterEach(() => resetRuntime())

const files = {
  'site/content/de/_index.yml': 'heroTitle: "Hallo!"\n',
  'site/content/de/_global.yml': 'companyName: "Acme GmbH"\n',
  'site/content/de/about/_index.yml': 'heroTitle: "Über uns"\n',
  'site/content/de/_collections/posts/second.yml': 'title: "Zweiter"\n',
}

/** A site whose pages must be prerenderable: reading the request is a failure. */
function setup(options: Parameters<typeof createTestRuntime>[0] = {}) {
  createTestRuntime({ files, ...options })
  Object.assign(getRuntime(), { requestPath: async () => { throw new Error('read the request') } })
}

const Company = () => <b><Copy field="companyName" scope="_global" /></b>

describe('<Copy.Page>', () => {
  it('gives every field inside it a scope and a language, and adds no markup', async () => {
    setup()
    expect(
      await render(
        <Copy.Page scope="about" locale="de">
          <h1><Copy field="heroTitle" /></h1>
          <Copy field="companyName" scope="_global" />
          <Copy.List collection="posts" limit={1} orderBy="title" direction="desc">{() => <p><Copy field="title" /></p>}</Copy.List>
          <Copy.Item collection="posts" item="second"><Copy field="title" /></Copy.Item>
        </Copy.Page>,
      ),
    ).toBe('<h1>Über uns</h1>Acme GmbH<p>Zweiter</p>Zweiter')
  })

  it('keeps the scope for what a list shows when it has no items', async () => {
    setup()
    const list = (
      <Copy.List collection="posts" filter={() => false} empty={<Copy field="heroTitle" />}>{() => 'item'}</Copy.List>
    )
    expect(await render(<Copy.Page scope="about" locale="de">{list}</Copy.Page>)).toBe('Über uns')
  })

  it('lets the nearest page win', async () => {
    setup()
    expect(
      await render(
        <Copy.Page scope="" locale="de">
          <Copy field="heroTitle" />
          <Copy.Page scope="about">{' '}<Copy field="heroTitle" /></Copy.Page>
        </Copy.Page>,
      ),
    ).toBe('Hallo! Über uns')
  })

  it('carries the language into other components', async () => {
    setup()
    expect(await render(<Copy.Page scope="" locale="de"><Company /></Copy.Page>)).toBe('<b>Acme GmbH</b>')
  })

  it('anchors to the page it names', async () => {
    setup({ editing: true })
    const html = await render(<Copy.Page scope="/about/" locale="de"><Copy field="heroTitle" /></Copy.Page>)
    expect(html).toContain('data-copy-scope="about"')
    expect(html).toContain('data-copy-locale="de"')
  })

  it('supplies a <CopyProvider> inside it', async () => {
    setup()
    const Title = () => <i>{useCopy().get('heroTitle')}</i>
    expect(
      await render(<Copy.Page scope="about" locale="de"><CopyProvider><Title /></CopyProvider></Copy.Page>),
    ).toBe('<i>Über uns</i>')
  })
})

describe('<CopyProvider>', () => {
  it('does not read the request when it is told the scope and the language', async () => {
    setup()
    const Title = () => <i>{useCopy().get('heroTitle')}</i>
    expect(await render(<CopyProvider scope="/about" locale="de"><Title /></CopyProvider>)).toBe('<i>Über uns</i>')
  })
})

describe('a field that <Copy.Page> cannot reach', () => {
  const Lost = () => <Copy field="heroTitle" />

  it('is an error, whichever of the two renders first', async () => {
    createTestRuntime({ files })
    await Copy.Page({ scope: 'about', locale: 'en', children: null })
    await expect(Copy({ field: 'heroTitle' })).rejects.toThrow(/Nothing says which scope "heroTitle"/)

    request.memo.clear()
    await Copy({ field: 'heroTitle' })
    await expect(Copy.Page({ scope: 'about', locale: 'en', children: null })).rejects.toThrow(/"heroTitle"/)
  })

  it('follows the route as before on a page that does not use it', async () => {
    createTestRuntime({ files, path: '/de/about' })
    expect(await render(<Lost />)).toBe('Über uns')
  })
})

describe('setCopyLocale', () => {
  it('speaks for everything that names no language', async () => {
    setup()
    setCopyLocale('de')

    expect((await getCopy({ scope: 'about' })).get('heroTitle')).toBe('Über uns')
    expect((await getList('posts')).map((item) => item.data.title)).toContain('Zweiter')
    expect(await render(<Company />)).toBe('<b>Acme GmbH</b>')
    expect(await render(<Copy field="companyName" scope="_global" locale="en" />)).toBe('Acme Ltd')
  })

  it('refuses a second language and an unknown one', () => {
    setup()
    setCopyLocale('de')
    setCopyLocale('de')
    expect(() => setCopyLocale('en')).toThrow(/already being rendered in "de"/)
    expect(() => setCopyLocale('fr')).toThrow(/not one of the locales/)
  })
})
