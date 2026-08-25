import { afterEach, describe, expect, it } from 'vitest'
import { Copy } from '../../src/index.js'
import { resetRuntime } from '../../src/server/runtime.js'
import { createTestRuntime, render, renderRaw } from '../helpers/runtime.js'

afterEach(() => resetRuntime())

describe('<Copy.Image>', () => {
  it('pulls src, alt and dimensions from the typed node', async () => {
    createTestRuntime({ path: '/about' })
    const html = await render(<Copy.Image field="aboutImg" />)

    expect(html).toContain('src="/content/about/hero.png"')
    expect(html).toContain('alt="The team"')
    expect(html).toContain('width="1200"')
    expect(html).toContain('height="800"')
    expect(html).toContain('data-next-image="true"')
  })

  it('optimises a remote source from an allowlisted host', async () => {
    createTestRuntime({ path: '/about' })
    const html = await render(<Copy.Image field="remoteImg" />)

    expect(html).toContain('data-next-image="true"')
    expect(html).toContain('src="https://cdn.example.com/a.png"')
  })

  it('renders an undeclared host as a plain img rather than throwing', async () => {
    createTestRuntime({ path: '/about' })
    const html = await render(<Copy.Image field="blockedImg" />)

    expect(html).not.toContain('data-next-image')
    expect(html).toContain('<img')
    expect(html).toContain('src="https://evil.example.org/a.png"')
  })

  it('falls back to the default locale mirror for an untranslated image', async () => {
    createTestRuntime({ path: '/de/about' })
    expect(await render(<Copy.Image field="aboutImg" />)).toContain('src="/content/about/hero.png"')
  })

  it('uses the locale mirror when an override exists', async () => {
    createTestRuntime({
      path: '/de/about',
      files: {
        'site/content/de/about/_index.yml':
          'aboutImg:\n  _type: image\n  src: "hero.png"\n  alt: "Das Team"\n  width: 1200\n  height: 800\n',
        'site/public/content/de/about/hero.png': 'binary',
      },
    })

    const html = await render(<Copy.Image field="aboutImg" />)
    expect(html).toContain('src="/content/de/about/hero.png"')
    expect(html).toContain('alt="Das Team"')
  })

  it('renders a plain img when dimensions are absent', async () => {
    createTestRuntime({
      path: '/about',
      files: {
        'site/content/about/_index.yml':
          'noSize:\n  _type: image\n  src: "x.png"\n  alt: "No size"\n',
      },
    })

    const html = await render(<Copy.Image field="noSize" />)
    expect(html).not.toContain('data-next-image')
    expect(html).not.toContain('width=')
  })

  it('renders nothing for a missing image outside editor mode', async () => {
    createTestRuntime({ path: '/about' })
    expect(await render(<Copy.Image field="nope" />)).toBe('')
  })

  it('renders a placeholder for a missing image in editor mode', async () => {
    createTestRuntime({ path: '/about', editing: true })
    const html = await render(<Copy.Image field="nope" />)

    expect(html).toContain('data-copy-empty="true"')
    expect(html).toContain('data-copy-kind="image"')
  })

  it('puts editing attributes on the image itself, adding no wrapper', async () => {
    createTestRuntime({ path: '/about', editing: true })
    const html = await render(<Copy.Image field="aboutImg" />)

    // React hoists its own preload link; what matters is that copy-ink adds no
    // wrapping element of its own around the image.
    expect(html).not.toContain('<span')
    expect(html).not.toContain('<div')
    expect(html).toMatch(/<img[^>]*data-copy-field="aboutImg"/)
  })

  it('resolves a collection item image against the item mirror', async () => {
    createTestRuntime({ path: '/blog/hello-world' })

    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <Copy.Image field="cover" />
      </Copy.Item>,
    )

    expect(html).toContain('src="/content/_collections/posts/hello-world/cover.png"')
  })
})

describe('<Copy.Rich>', () => {
  it('renders Markdown through the allowlist with no wrapper in production', async () => {
    createTestRuntime({ path: '/blog/hello-world' })

    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <Copy.Rich field="body" />
      </Copy.Item>,
    )

    expect(html).toBe('<p>A first <strong>post</strong>.</p>')
  })

  it('renders nothing for a missing field', async () => {
    createTestRuntime({ path: '/' })
    expect(await render(<Copy.Rich field="nope" />)).toBe('')
  })

  it('wraps in a click target in editor mode', async () => {
    createTestRuntime({ path: '/blog/hello-world', editing: true })

    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <Copy.Rich field="body" />
      </Copy.Item>,
    )

    expect(html).toContain('data-copy-kind="rich"')
    expect(html).toContain('<strong>post</strong>')
  })

  it('never emits markup from HTML in the source', async () => {
    createTestRuntime({
      path: '/',
      files: { 'site/content/_index.yml': 'body: "<script>alert(1)</script> hi"\n' },
    })

    const html = await render(<Copy.Rich field="body" />)
    expect(html).not.toContain('<script')
    expect(html).toContain('hi')
  })
})

describe('production output purity', () => {
  it('adds no element, class or style around plain copy', async () => {
    createTestRuntime({ path: '/' })
    const raw = await renderRaw(<Copy field="heroTitle" />)

    expect(raw).not.toContain('<span')
    expect(raw).not.toContain('class=')
    expect(raw).not.toContain('data-copy')
  })

  it('emits no copy-ink attributes anywhere on a visitor page', async () => {
    createTestRuntime({ path: '/about' })

    const raw = await renderRaw(
      <main>
        <h1>
          <Copy field="heroTitle" />
        </h1>
        <Copy.Image field="aboutImg" />
      </main>,
    )

    expect(raw).not.toContain('data-copy')
  })
})
