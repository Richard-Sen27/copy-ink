import { afterEach, describe, expect, it } from 'vitest'
import { Copy } from '../../src/index.js'
import { CTX_PROP, type CopyContext } from '../../src/components/context.js'
import { injectContext } from '../../src/components/inject.js'
import { resetRuntime } from '../../src/server/runtime.js'
import { createTestRuntime, render } from '../helpers/runtime.js'

afterEach(() => resetRuntime())

const ctx: CopyContext = {
  scope: '_collections/posts/hello-world',
  locale: 'en',
  collection: 'posts',
  slug: 'hello-world',
  data: { title: 'Injected' },
}

const propsOf = (node: unknown): Record<string, unknown> =>
  (node as { props: Record<string, unknown> }).props

describe('injectContext', () => {
  it('reaches a field component through intervening host elements', () => {
    const tree = injectContext(
      <div>
        <h1>
          <Copy field="title" />
        </h1>
      </div>,
      ctx,
    )

    const h1 = propsOf(tree).children
    expect(propsOf(propsOf(h1).children)[CTX_PROP]).toBe(ctx)
  })

  it('gives a field with an explicit scope the language, and nothing else', async () => {
    createTestRuntime({ files: { 'site/content/de/_global.yml': 'companyName: "Acme GmbH"\n' } })
    const tree = injectContext(<Copy field="companyName" scope="_global" />, { ...ctx, locale: 'de' })

    expect(propsOf(tree)[CTX_PROP]).toMatchObject({ locale: 'de' })
    expect(await render(tree)).toBe('Acme GmbH')
  })

  it('gives a nested Copy.Item the context but not its children, which it looks after', () => {
    const inner = (
      <Copy.Item collection="posts" item="second">
        <Copy field="title" />
      </Copy.Item>
    )

    const given = propsOf(injectContext(inner, ctx))
    expect(given[CTX_PROP]).toBe(ctx)
    expect(given.children).toBe(propsOf(inner).children)
  })

  it('returns primitives and nullish children untouched', () => {
    expect(injectContext('text', ctx)).toBe('text')
    expect(injectContext(42, ctx)).toBe(42)
    expect(injectContext(null, ctx)).toBeNull()
    expect(injectContext(undefined, ctx)).toBeUndefined()
    expect(injectContext(false, ctx)).toBe(false)
  })

  it('maps over arrays and preserves keys', () => {
    const tree = injectContext(
      [<Copy key="a" field="title" />, <Copy key="b" field="date" />],
      ctx,
    )

    const children = tree as Array<{ key: string | null }>
    expect(children).toHaveLength(2)
    expect(children[0]?.key).toContain('a')
  })

  it('returns the original node when nothing changed', () => {
    const tree = <div><span>plain</span></div>
    expect(injectContext(tree, ctx)).toBe(tree)
  })
})

describe('injection boundary', () => {
  it('cannot reach a Copy rendered from inside another component body', async () => {
    createTestRuntime({ path: '/blog/hello-world' })

    // `Title` returns <Copy> from its own body, so the element does not exist
    // in the tree Copy.Item receives and cannot be given the item context.
    // It falls back to the current route — which is why such a Copy needs an
    // explicit `scope`.
    function Title() {
      return <Copy field="heroTitle" />
    }

    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <Title />
      </Copy.Item>,
    )

    expect(html).toBe('')
  })

  it('does reach a Copy passed as a child of a custom component', async () => {
    createTestRuntime({ path: '/blog/hello-world' })

    function Card({ children }: { children: React.ReactNode }) {
      return <section>{children}</section>
    }

    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <Card>
          <Copy field="title" />
        </Card>
      </Copy.Item>,
    )

    expect(html).toBe('<section>Hello world</section>')
  })

  it('works around the boundary with an explicit scope', async () => {
    createTestRuntime({ path: '/blog/hello-world' })

    function Title() {
      return <Copy field="title" scope="_collections/posts/hello-world" />
    }

    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <Title />
      </Copy.Item>,
    )

    expect(html).toBe('Hello world')
  })
})
