import { describe, expect, it } from 'vitest'
import { findCopyAlias, reexportsCopy, resolveCopyAlias, scanSource } from '../../src/manifest/scanner.js'

const scan = (source: string, routeScope: string | null = 'contact') =>
  scanSource(source, 'app/page.tsx', { routeScope })

const fields = (source: string, routeScope: string | null = 'contact') =>
  scan(source, routeScope).entries.map((entry) => ({
    component: entry.component,
    field: entry.field,
    scope: entry.scope,
    scopeSource: entry.scopeSource,
    collection: entry.collection,
  }))

describe('findCopyAlias', () => {
  it('finds the default import name', () => {
    expect(findCopyAlias("import { Copy } from 'copy-ink'")).toBe('Copy')
  })

  it('finds an alias', () => {
    expect(findCopyAlias("import { Copy as Content } from 'copy-ink'")).toBe('Content')
  })

  it('handles other named imports alongside it', () => {
    expect(findCopyAlias("import { useCopy, Copy as C } from 'copy-ink'")).toBe('C')
  })

  it('returns null when Copy is not imported', () => {
    expect(findCopyAlias("import { useCopy } from 'copy-ink'")).toBeNull()
  })
})

describe('scanSource basics', () => {
  it('finds a self-closing field', () => {
    expect(fields('<Copy field="heroTitle" />')).toEqual([
      { component: 'Copy', field: 'heroTitle', scope: 'contact', scopeSource: 'route', collection: null },
    ])
  })

  it('finds a dot path', () => {
    expect(fields('<Copy field="hero.subtitle" />')[0]?.field).toBe('hero.subtitle')
  })

  it('records an explicit absolute scope', () => {
    expect(fields('<Copy field="heroTitle" scope="about" />')[0]).toMatchObject({
      scope: 'about',
      scopeSource: 'prop',
    })
  })

  it('normalises a slashed scope', () => {
    expect(fields('<Copy field="x" scope="/about/team/" />')[0]?.scope).toBe('about/team')
  })

  it('records the global scope', () => {
    expect(fields('<Copy field="companyName" scope="_global" />')[0]?.scope).toBe('_global')
  })

  it('reads a braced string literal', () => {
    expect(fields("<Copy field={'heroTitle'} />")[0]?.field).toBe('heroTitle')
  })

  it('finds the other components', () => {
    const source = `
      <Copy.Rich field="body" />
      <Copy.Image field="cover" />
    `
    expect(fields(source).map((f) => f.component)).toEqual(['Copy.Rich', 'Copy.Image'])
  })

  it('reports line and column', () => {
    const { entries } = scan('\n\n  <Copy field="a" />')
    expect(entries[0]).toMatchObject({ line: 3, column: 3 })
  })

  it('has no scope for a file that is not a route', () => {
    expect(fields('<Copy field="a" />', null)[0]).toMatchObject({
      scope: null,
      scopeSource: 'unknown',
    })
  })
})

describe('scanSource collection context', () => {
  it('scopes fields inside Copy.Item to the collection', () => {
    const source = `
      <Copy.Item collection="posts" item={params.slug}>
        <h1><Copy field="title" /></h1>
        <Copy.Rich field="body" />
      </Copy.Item>
    `
    expect(fields(source)).toEqual([
      { component: 'Copy.Item', field: null, scope: null, scopeSource: 'collection', collection: 'posts' },
      { component: 'Copy', field: 'title', scope: null, scopeSource: 'collection', collection: 'posts' },
      { component: 'Copy.Rich', field: 'body', scope: null, scopeSource: 'collection', collection: 'posts' },
    ])
  })

  it('scopes fields inside a Copy.List render prop', () => {
    const source = `
      <Copy.List collection="posts" limit={10}>
        {(item) => (
          <article key={item.slug}>
            <Copy field="title" />
            <Copy.Image field="cover" />
          </article>
        )}
      </Copy.List>
    `
    expect(fields(source).slice(1)).toEqual([
      { component: 'Copy', field: 'title', scope: null, scopeSource: 'collection', collection: 'posts' },
      { component: 'Copy.Image', field: 'cover', scope: null, scopeSource: 'collection', collection: 'posts' },
    ])
  })

  it('lets an explicit scope escape the collection context', () => {
    const source = `
      <Copy.Item collection="posts" item="hello">
        <Copy field="companyName" scope="_global" />
      </Copy.Item>
    `
    expect(fields(source)[1]).toMatchObject({ scope: '_global', scopeSource: 'prop' })
  })

  it('restores the outer scope after the item closes', () => {
    const source = `
      <Copy.Item collection="posts" item="hello"><Copy field="title" /></Copy.Item>
      <Copy field="heroTitle" />
    `
    const result = fields(source)
    expect(result[1]).toMatchObject({ collection: 'posts' })
    expect(result[2]).toMatchObject({ collection: null, scope: 'contact' })
  })

  it('captures a literal item slug', () => {
    const { entries } = scan('<Copy.Item collection="posts" item="hello-world"><Copy field="t" /></Copy.Item>')
    expect(entries[0]?.item).toBe('hello-world')
    expect(entries[1]?.item).toBe('hello-world')
  })

  it('leaves a dynamic item slug null', () => {
    const { entries } = scan('<Copy.Item collection="posts" item={params.slug}><Copy field="t" /></Copy.Item>')
    expect(entries[0]?.item).toBeNull()
  })
})

describe('scanSource does not trip on ordinary code', () => {
  it('ignores a Copy element inside a string', () => {
    expect(fields('const s = "<Copy field=\\"nope\\" />"')).toEqual([])
    expect(fields("const s = '<Copy field=\"nope\" />'")).toEqual([])
  })

  it('ignores a Copy element inside a template literal', () => {
    expect(fields('const s = `<Copy field="nope" />`')).toEqual([])
  })

  it('ignores commented-out usage', () => {
    expect(fields('// <Copy field="nope" />')).toEqual([])
    expect(fields('/* <Copy field="nope" /> */')).toEqual([])
    expect(fields('/**\n * <Copy field="nope" />\n */')).toEqual([])
  })

  it('ignores a Copy element inside a regex literal', () => {
    expect(fields('const re = /<Copy field="nope" \\/>/g')).toEqual([])
  })

  it('is not confused by apostrophes in JSX text', () => {
    const source = `
      <p>Here's what we don't do</p>
      <Copy field="heroTitle" />
    `
    expect(fields(source)).toHaveLength(1)
  })

  it('is not confused by a quote in JSX text', () => {
    expect(fields('<p>She said "hi"</p><Copy field="a" />')).toHaveLength(1)
  })

  it('is not confused by generics', () => {
    const source = `
      const [x, setX] = useState<Record<string, number>>({})
      const y = a < b && c > d
      return <Copy field="a" />
    `
    expect(fields(source)).toHaveLength(1)
  })

  it('is not confused by a division that follows an identifier', () => {
    expect(fields('const ratio = width / height; const el = <Copy field="a" />')).toHaveLength(1)
  })

  it('handles fragments', () => {
    expect(fields('<><Copy field="a" /><Copy field="b" /></>')).toHaveLength(2)
  })

  it('handles nested expressions inside JSX children', () => {
    const source = `
      <div>
        {items.map((i) => <span key={i}>{i}</span>)}
        <Copy field="heroTitle" />
      </div>
    `
    expect(fields(source)).toHaveLength(1)
  })

  it('handles a conditional branch, which runtime registration would miss', () => {
    const source = `
      <div>
        {isPromo ? <Copy field="promoBanner" /> : null}
      </div>
    `
    expect(fields(source)).toEqual([
      { component: 'Copy', field: 'promoBanner', scope: 'contact', scopeSource: 'route', collection: null },
    ])
  })

  it('ignores a component that merely starts with the alias', () => {
    expect(fields('<CopyButton field="a" />')).toEqual([])
  })

  it('ignores an unknown Copy member', () => {
    expect(fields('<Copy.Video field="a" />')).toEqual([])
  })
})

describe('scanSource aliasing', () => {
  it('follows an aliased import', () => {
    const source = `
      import { Copy as Content } from 'copy-ink'
      export default () => <Content field="heroTitle" />
    `
    expect(scanSource(source, 'app/page.tsx', { routeScope: '' }).entries).toHaveLength(1)
  })

  it('ignores the original name once aliased', () => {
    const source = `
      import { Copy as Content } from 'copy-ink'
      export default () => <Copy field="heroTitle" />
    `
    expect(scanSource(source, 'app/page.tsx', { routeScope: '' }).entries).toHaveLength(0)
  })
})

describe('scanSource diagnostics', () => {
  it('warns about a non-literal field', () => {
    const { entries, issues } = scan('<Copy field={key} />')
    expect(entries).toEqual([])
    expect(issues[0]?.code).toBe('dynamic-field')
    expect(issues[0]?.line).toBe(1)
  })

  it('warns about a non-literal collection', () => {
    const { issues } = scan('<Copy.List collection={name}>{() => null}</Copy.List>')
    expect(issues.map((i) => i.code)).toContain('dynamic-collection')
  })

  it('records a locale prop', () => {
    const { entries } = scan('<Copy field="a" locale="de" />')
    expect(entries[0]?.locale).toBe('de')
  })
})

describe('scanSource inside attributes', () => {
  it('survives an apostrophe in JSX passed as a prop', () => {
    const source = `
      <Copy.List collection="posts" empty={<p>There aren't any yet</p>}>
        {(item) => <h2><Copy field="title" /></h2>}
      </Copy.List>
    `
    expect(fields(source)).toMatchObject([
      { component: 'Copy.List', collection: 'posts' },
      { field: 'title', collection: 'posts', scope: null },
    ])
  })

  it('finds a field in a prop, scoped to what surrounds the element', () => {
    const source = `
      <Copy.List collection="posts" empty={<Copy field="nothingYet" />}>
        {() => <Card title={<Copy field="title" />} />}
      </Copy.List>
    `
    expect(fields(source)).toMatchObject([
      { component: 'Copy.List' },
      { field: 'nothingYet', collection: null, scope: 'contact' },
      { field: 'title', collection: 'posts' },
    ])
  })
})

describe('scanSource across several components', () => {
  it('still knows a comment for one after a map()', () => {
    const source = `
      export const A = () => <ul>{items.map((i) => <li>{i}</li>)}</ul>
      /** Usage: <Copy field="old" /> */
      // <Copy field="older" />
      export const B = () => <Copy field="b" />
    `
    expect(fields(source).map((entry) => entry.field)).toEqual(['b'])
  })

  it('is not thrown by generic functions', () => {
    const source = `
      const a = <T extends object>(x: T) => x
      const b = <T,>(x: T) => x
      type F = { f: <T>(x: T) => void }
      export const C = () => <p>Don't <Copy field="c" /></p>
    `
    expect(fields(source).map((entry) => entry.field)).toEqual(['c'])
  })
})

describe('scanSource scopes it cannot follow', () => {
  it('records no scope for one from a variable, rather than the route', () => {
    expect(fields('<Copy field="a" scope={scope} />')[0]).toMatchObject({ scope: null, scopeSource: 'unknown' })
  })
})

describe('resolveCopyAlias', () => {
  const lucide = "import { Copy, Check } from 'lucide-react'"
  const local = "import { Copy } from '@/components/copy'"

  it('leaves an icon called Copy alone', () => {
    expect(resolveCopyAlias(lucide, true)).toBeNull()
    expect(scanSource(`${lucide}\nconst a = <Copy className="h-4" />`, 'a.tsx').issues).toEqual([])
  })

  it('follows a project module that passes Copy on', () => {
    expect(resolveCopyAlias(local, false)).toBeNull()
    expect(resolveCopyAlias(local, true)).toBe('Copy')
    expect(reexportsCopy("export { Copy } from 'copy-ink'")).toBe(true)
    expect(reexportsCopy("import { Copy as C } from 'copy-ink'\nexport { C as Copy }")).toBe(true)
    expect(reexportsCopy("import { Copy } from 'copy-ink'\nexport default 1")).toBe(false)
  })
})

describe('<Copy.Each>', () => {
  it('is a field like any other, in whatever context it stands', () => {
    expect(fields('<Copy.Each field="tags">{(tag) => <li>{tag}</li>}</Copy.Each>')).toEqual([
      { component: 'Copy.Each', field: 'tags', scope: 'contact', scopeSource: 'route', collection: null },
    ])
    expect(
      fields('<Copy.Item collection="posts" item="a"><Copy.Each field="tags">{(t) => t}</Copy.Each></Copy.Item>')[1],
    ).toMatchObject({ field: 'tags', collection: 'posts' })
  })

  it('does not lend its scope to the fields inside it', () => {
    const found = fields(
      '<Copy.Each field="nav" scope="_global">{(l) => <a><Copy field="more" />{l.label}</a>}</Copy.Each>',
    )
    expect(found.map((entry) => entry.scope)).toEqual(['_global', 'contact'])
  })

  it('does not mistake an image in hand for a field it cannot read', () => {
    const { entries, issues } = scan('<Copy.Image node={entry.photo} />')
    expect(entries).toEqual([])
    expect(issues).toEqual([])
    expect(scan('<Copy.Image field={name} />').issues).toHaveLength(1)
  })
})

describe('<Copy.Page>', () => {
  it('is the scope of the fields inside it, except a collection item\'s', () => {
    const { entries, issues } = scan(`<Copy.Page scope="/about/" locale="de">
      <Copy field="title" /><Copy field="name" scope="_global" />
      <Copy.List collection="posts">{() => <Copy field="title" />}</Copy.List>
    </Copy.Page>`)

    expect(entries.map(({ field, scope, collection, locale }) => [field, scope, collection, locale])).toEqual([
      ['title', 'about', null, 'de'],
      ['name', '_global', null, 'de'],
      [null, null, 'posts', null],
      ['title', null, 'posts', null],
    ])
    expect(issues).toEqual([])
  })

  it('knows nothing about a computed scope', () => {
    expect(scan('<Copy.Page scope={scope}><Copy field="title" /></Copy.Page>').entries[0]).toMatchObject({
      scope: null,
      scopeSource: 'unknown',
    })
  })

  it('reports a field left outside, which would throw on the page', () => {
    const { issues } = scan('<><Copy field="lost" /><Copy.Page scope="about"><Copy field="title" /></Copy.Page></>')
    expect(issues.map((found) => [found.code, found.message])).toEqual([
      ['scope-not-passed', '"lost" is outside <Copy.Page> and names no scope.'],
    ])
  })
})
