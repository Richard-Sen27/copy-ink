import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CopyInkConfig } from '../../src/config/index.js'
import { Copy } from '../../src/index.js'
import { resetRuntime } from '../../src/server/runtime.js'
import { baseConfig, createTestRuntime, render } from '../helpers/runtime.js'

afterEach(() => {
  resetRuntime()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const files = {
  'site/content/_index.yml': 'tags: [red, blue]\nnone: []\ntitle: "Text"\nhint: "Read on"\n',
  'site/content/_global.yml':
    'nav:\n  links:\n    - label: "Home"\n      href: "/"\n    - label: "Blog"\n      href: "/blog"\n',
  'site/content/de/_index.yml': 'hint: "Weiter"\n',
  'site/content/about/_index.yml':
    'team:\n  - name: "Ada"\n    photo:\n      _type: image\n      src: "ada.png"\n      alt: "Ada"\n      width: 10\n      height: 20\n  -\n  - name: "Bo"\n',
  'site/content/_collections/posts/hello-world.yml': 'title: "Hello"\ndate: "2026-01-02"\ntags: [x, y]\n',
  'site/content/_collections/posts/second.yml': 'title: "Second"\ndate: "2026-02-02"\n',
}

const tags = <Copy.Each field="tags">{(tag) => <li>{tag}</li>}</Copy.Each>

describe('<Copy.Each> for a visitor', () => {
  it('renders the entries and nothing around them', async () => {
    createTestRuntime({ files })
    expect(await render(<ul>{tags}</ul>)).toBe('<ul><li>red</li><li>blue</li></ul>')
  })

  it('hands records over whole, with their index, from any scope', async () => {
    createTestRuntime({ files, path: '/about' })
    const html = await render(
      <Copy.Each field="nav.links" scope="_global">
        {(link, index) => <a href={link.href}>{index}{link.label}</a>}
      </Copy.Each>,
    )
    expect(html).toBe('<a href="/">0Home</a><a href="/blog">1Blog</a>')
  })

  it('falls back to the default locale for the list alone', async () => {
    createTestRuntime({ files, path: '/de' })
    expect(await render(<>{tags}<Copy field="hint" /></>)).toBe('<li>red</li><li>blue</li>Weiter')
  })

  it('renders `empty` for a list that is empty or missing', async () => {
    createTestRuntime({ files })
    const list = (field: string) => (
      <Copy.Each field={field} empty={<Copy field="hint" />}>{() => 'entry'}</Copy.Each>
    )
    expect(await render(list('none'))).toBe('Read on')
    expect(await render(list('absent'))).toBe('Read on')
    expect(await render(<Copy.Each field="absent">{() => 'entry'}</Copy.Each>)).toBe('')
  })

  it('serves an image inside an entry, and skips an unfinished entry', async () => {
    createTestRuntime({ files, path: '/de/about' })
    const html = await render(
      <Copy.Each field="team">
        {(member) => <p>{member.name}<Copy.Image node={member.photo} sizes="10vw" />{member.photo?.src}</p>}
      </Copy.Each>,
    )

    expect(html).toContain('data-next-image="true"')
    expect(html).toContain('src="/content/about/ada.png"')
    expect(html).toContain('/>/content/about/ada.png</p>')
    expect(html).toContain('<p>Bo</p>')
    expect(html.match(/<p>/g)).toHaveLength(2)
  })
})

describe('<Copy.Each> inside a collection', () => {
  it('reads the item, and passes the item on to the fields it renders', async () => {
    createTestRuntime({ files })
    const html = await render(
      <Copy.Item collection="posts" item="hello-world">
        <Copy.Each field="tags">{(tag) => <p>{tag}:<Copy field="title" /></p>}</Copy.Each>
        <Copy.Each field="nav.links" scope="_global">{(link) => <i>{link.label}:<Copy field="title" /></i>}</Copy.Each>
      </Copy.Item>,
    )
    expect(html).toBe('<p>x:Hello</p><p>y:Hello</p><i>Home:Hello</i><i>Blog:Hello</i>')
  })

  it('works for every row of a list', async () => {
    createTestRuntime({ files })
    const html = await render(
      <Copy.List collection="posts" orderBy="date" direction="asc">
        {() => <p><Copy.Each field="tags" empty="-">{(tag) => <i>{tag}</i>}</Copy.Each></p>}
      </Copy.List>,
    )
    expect(html).toContain('<p><i>x</i><i>y</i></p><p>-</p>')
  })
})

describe('<Copy.Each> in editor mode', () => {
  it('puts the entries in one boxless anchor', async () => {
    createTestRuntime({ files, path: '/de', editing: true })
    const html = await render(<ul>{tags}</ul>)

    expect(html).toMatch(/^<ul><span [^>]*style="display:contents"><li>red<\/li><li>blue<\/li><\/span><\/ul>$/)
    expect(html).toContain('data-copy-field="tags"')
    expect(html).toContain('data-copy-kind="list"')
    expect(html).toContain('data-copy-locale="de"')
    expect(html).toContain('data-copy-fallback="en"')
  })

  it('locks a list its schema marks as not editable', async () => {
    const config: CopyInkConfig = {
      ...baseConfig,
      pages: { '': { fields: { tags: { type: 'list', of: { type: 'text' }, editable: false } } } },
    }
    createTestRuntime({ files, config, editing: true })
    expect(await render(tags)).toContain('data-copy-locked="true"')
  })

  it('anchors table rows themselves, which no element may stand around', async () => {
    createTestRuntime({ files, editing: true })
    const html = await render(
      <table><tbody><Copy.Each field="tags">{(tag) => <tr><td>{tag}</td></tr>}</Copy.Each></tbody></table>,
    )
    expect(html).not.toContain('<span')
    expect(html.match(/<tr [^>]*data-copy-field="tags"/g)).toHaveLength(2)
  })

  it('leaves something to click when there are no entries', async () => {
    createTestRuntime({ files, editing: true })

    for (const field of ['none', 'absent']) {
      const bare = await render(<Copy.Each field={field}>{() => 'entry'}</Copy.Each>)
      expect(bare).toMatch(new RegExp(`data-copy-empty="true"[^>]*>${field}</span>`))
      expect(bare).not.toContain('display:contents')

      const filled = await render(<Copy.Each field={field} empty={<p>Soon</p>}>{() => 'entry'}</Copy.Each>)
      expect(filled).toContain('data-copy-kind="list"')
      expect(filled).toContain('><p>Soon</p></span>')
    }
  })
})

describe('<Copy.Each> on a field that is not a list', () => {
  const props = { field: 'title', children: () => 'entry' } as const

  it('tells the developer, and spares the live page', async () => {
    createTestRuntime({ files })
    await expect(Copy.Each(props)).rejects.toThrow(/does not hold a list/)

    vi.stubEnv('NODE_ENV', 'production')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await Copy.Each(props)).toBeNull()
  })
})

describe('<Copy.Image node>', () => {
  it('finds a relative source through the scope, the item or the route', async () => {
    createTestRuntime({ files, path: '/about' })
    const node = { _type: 'image', src: 'a.png' } as const

    expect(await render(<Copy.Image node={node} />)).toContain('src="/content/about/a.png"')
    expect(await render(<Copy.Image node={node} scope="contact" />)).toContain('src="/content/contact/a.png"')
    expect(
      await render(<Copy.Item collection="posts" item="second"><Copy.Image node={node} /></Copy.Item>),
    ).toContain('src="/content/_collections/posts/second/a.png"')
    expect(await render(<Copy.Image node={undefined} />)).toBe('')
  })
})
