import { afterEach, describe, expect, it } from 'vitest'
import { Copy } from '../../src/index.js'
import { resetRuntime } from '../../src/server/runtime.js'
import { baseConfig, createTestRuntime, render } from '../helpers/runtime.js'

afterEach(() => resetRuntime())

describe('<Copy.Item>', () => {
  it('scopes its subtree to the item, through intervening elements', async () => {
    createTestRuntime({ path: '/blog/hello-world' })

    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <h1>
          <Copy field="title" />
        </h1>
        <Copy.Rich field="body" />
      </Copy.Item>,
    )

    expect(html).toContain('<h1>Hello world</h1>')
    expect(html).toContain('<strong>post</strong>')
  })

  it('lets an explicit scope escape the collection context', async () => {
    createTestRuntime({ path: '/blog/hello-world' })

    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <Copy field="companyName" scope="_global" />
      </Copy.Item>,
    )

    expect(html).toBe('Acme Ltd')
  })

  it('renders nothing for an unknown item', async () => {
    createTestRuntime({ path: '/blog/nope' })

    expect(
      await render(
        <Copy.Item collection="posts" item="nope">
          <Copy field="title" />
        </Copy.Item>,
      ),
    ).toBe('')
  })

  it('throws for an unknown item when missingField is "error"', async () => {
    createTestRuntime({ path: '/blog/nope', config: { ...baseConfig, missingField: 'error' } })

    await expect(
      Copy.Item({ collection: 'posts', item: 'nope', children: null }),
    ).rejects.toThrow(/No item "nope"/)
  })

  it('falls back to the default locale for an untranslated item', async () => {
    createTestRuntime({ path: '/de/blog/hello-world' })

    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <Copy field="title" />
      </Copy.Item>,
    )

    expect(html).toBe('Hello world')
  })

  it('carries the collection into editor anchors', async () => {
    createTestRuntime({ path: '/blog/hello-world', editing: true })

    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <Copy field="title" />
      </Copy.Item>,
    )

    expect(html).toContain('data-copy-collection="posts"')
    expect(html).toContain('data-copy-slug="hello-world"')
    expect(html).toContain('data-copy-scope="_collections/posts/hello-world"')
  })

  it('marks a schema field with editable:false as locked', async () => {
    createTestRuntime({ path: '/blog/hello-world', editing: true })

    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <Copy field="status" />
      </Copy.Item>,
    )

    expect(html).toContain('data-copy-locked="true"')
  })
})

describe('<Copy.List>', () => {
  it('iterates items in the schema order and hides drafts', async () => {
    createTestRuntime({ path: '/blog' })

    const html = await render(
      <Copy.List collection="posts">
        {(item) => (
          <article key={item.slug}>
            <Copy field="title" />
          </article>
        )}
      </Copy.List>,
    )

    expect(html).toBe('<article>Second post</article><article>Hello world</article>')
  })

  it('honours limit, orderBy and direction', async () => {
    createTestRuntime({ path: '/blog' })

    const html = await render(
      <Copy.List collection="posts" limit={1} orderBy="date" direction="asc">
        {(item) => <span key={item.slug}><Copy field="title" /></span>}
      </Copy.List>,
    )

    expect(html).toBe('<span>Hello world</span>')
  })

  it('applies a filter', async () => {
    createTestRuntime({ path: '/blog' })

    const html = await render(
      <Copy.List collection="posts" filter={(item) => item.slug === 'second'}>
        {(item) => <span key={item.slug}><Copy field="title" /></span>}
      </Copy.List>,
    )

    expect(html).toBe('<span>Second post</span>')
  })

  it('shows drafts in editor mode', async () => {
    createTestRuntime({ path: '/blog', editing: true })

    const html = await render(
      <Copy.List collection="posts">
        {(item) => <span key={item.slug}><Copy field="title" /></span>}
      </Copy.List>,
    )

    expect(html).toContain('Hidden')
  })

  it('renders the empty fallback for an empty collection', async () => {
    createTestRuntime({
      path: '/blog',
      files: {},
      config: {
        ...baseConfig,
        collections: {
          posts: { ...baseConfig.collections!.posts!, path: '_collections/nothing' },
        },
      },
    })

    const html = await render(
      <Copy.List collection="posts" empty={<p>No posts yet.</p>}>
        {(item) => <span key={item.slug} />}
      </Copy.List>,
    )

    expect(html).toBe('<p>No posts yet.</p>')
  })

  it('gives the render function the item and its index', async () => {
    createTestRuntime({ path: '/blog' })

    const html = await render(
      <Copy.List collection="posts">
        {(item, index) => (
          <span key={item.slug}>
            {index}:{item.slug}
          </span>
        )}
      </Copy.List>,
    )

    expect(html).toContain('<span>0:second</span>')
    expect(html).toContain('<span>1:hello-world</span>')
  })
})
