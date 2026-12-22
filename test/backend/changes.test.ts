import { describe, expect, it } from 'vitest'
import { buildCommitMessage, buildFileChanges, commitSubject } from '../../src/backend/apply.js'
import { resolveConfig } from '../../src/config/resolve.js'
import type { CopyInkConfig } from '../../src/config/index.js'
import { ContentStore } from '../../src/content/store.js'
import { memoryFs } from '../../src/core/fs.js'
import { parseContent } from '../../src/core/yaml.js'
import type { Change, FieldChange, ImageChange } from '../../src/editor/types.js'
import { baseConfig, defaultFiles } from '../helpers/runtime.js'

const PNG = 'iVBORw0KGgoAAAANSUhEUg=='
const POSTS = 'content/_collections/posts'

function build(
  changes: unknown[],
  options: { files?: Record<string, string>; config?: CopyInkConfig; detect?: boolean } = {},
) {
  const { config } = resolveConfig(options.config ?? baseConfig)
  const store = new ContentStore({
    root: 'site',
    config,
    fs: memoryFs({ ...defaultFiles, ...options.files }),
    cache: false,
  })

  const result = buildFileChanges(changes as Change[], {
    store,
    config,
    ...(options.detect ? { detectConflicts: true } : {}),
  })
  const at = (path: string) => result.files.find((file) => file.path === path)
  return { ...result, at, data: (path: string) => parseContent(at(path)!.content!) }
}

const field = (over: Partial<FieldChange> = {}): FieldChange => ({
  kind: 'field',
  scope: '',
  locale: 'en',
  field: 'heroTitle',
  before: 'Hello!',
  after: 'Hi',
  ...over,
})

const image = (over: Partial<ImageChange> = {}): ImageChange => ({
  kind: 'image',
  scope: 'about',
  locale: 'en',
  field: 'aboutImg',
  before: 'hero.png',
  path: 'content/about/new.png',
  filename: 'new.png',
  width: 10,
  height: 20,
  alt: '',
  data: PNG,
  ...over,
})

const item = (kind: string, slug: string, over: object = {}) => ({
  kind,
  collection: 'posts',
  locale: 'en',
  slug,
  ...over,
})

describe('locks hold on the server', () => {
  const post = `${'_collections/posts'}/hello-world`

  it.each([
    ['a path in _locked', field({ scope: 'contact', field: 'legalNotice' })],
    ['a schema field with editable: false', field({ scope: post, field: 'status', after: 'draft' })],
    ['a translation of a locked field', field({ scope: 'contact', locale: 'de', field: 'legalNotice' })],
    ['a locked field on a new item', item('item-create', 'n', { values: { status: 'live' } })],
  ])('refuses %s', (_name, change) => {
    expect(() => build([change])).toThrow(/is locked/)
  })

  it('refuses reserved and prototype keys, so a lock cannot be edited away', () => {
    for (const name of ['_locked', '__proto__.x', 'constructor', 'hero._type']) {
      expect(() => build([field({ field: name })])).toThrow(/not a field that can be edited/)
    }
    expect(() => build([item('item-create', 'n', { values: { _order: 1 } })])).toThrow(/not a field of/)
    expect(() => build([item('item-create', 'n', { values: { zzz: 1 } })])).toThrow(/not a field of/)
  })

  it('refuses another locale’s file addressed as a page', () => {
    expect(() => build([field({ scope: 'de/contact' })])).toThrow(/not a page that can be edited/)
  })
})

describe('values are checked on the server', () => {
  it('refuses a mapping where text belongs', () => {
    expect(() => build([field({ after: { a: 1 } })])).toThrow(/has to be text/)
    expect(() => build([field({ field: 'fresh', before: null, after: ['a'] })])).toThrow(/has to be text/)
  })

  it('refuses to write over a namespace or inside a value', () => {
    expect(() => build([field({ field: 'hero' })])).toThrow(/by your developer/)
    expect(() => build([field({ field: 'heroTitle.x' })])).toThrow(/nothing to edit inside/)
    expect(() => build([field({ scope: 'about', field: 'aboutImg.src', after: 'https://evil.org/x' })])).toThrow(
      /as a whole/,
    )
  })

  it('checks image hosts wherever an image hides', () => {
    const evil = { _type: 'image', src: 'https://evil.org/t.gif', alt: '' }
    const files = { 'site/content/gallery.yml': 'photos:\n  - _type: image\n    src: a.png\n' }

    expect(() => build([field({ scope: 'about', field: 'aboutImg', after: evil })])).toThrow(/not allowed/)
    expect(() => build([field({ scope: 'gallery', field: 'photos', after: [evil] })], { files })).toThrow(
      /not allowed/,
    )
    expect(() => build([item('item-create', 'n', { values: { cover: evil } })])).toThrow(/not allowed/)
  })

  it('lets an image the developer placed be described anew', () => {
    const { data } = build([
      image({ field: 'blockedImg', filename: 'https://evil.example.org/a.png', path: '', data: '', width: 0, height: 0, alt: 'New' }),
    ])
    expect(data('content/about/_index.yml').blockedImg).toMatchObject({ alt: 'New', width: 100 })
  })

  it('keeps the type a value already has', () => {
    const { data } = build(
      [
        field({ scope: 'p', field: 'price', before: '10', after: '12' }),
        field({ scope: 'p', field: 'open', before: 'true', after: 'false' }),
      ],
      { files: { 'site/content/p.yml': 'price: 10\nopen: true\n' } },
    )
    expect(data('content/p.yml')).toEqual({ price: 12, open: false })
  })

  it('uses a page’s declared schema', () => {
    const config: CopyInkConfig = {
      ...baseConfig,
      pages: { '': { fields: { tags: { type: 'list', of: { type: 'text' }, max: 1 } } } },
    }
    const change = field({ field: 'tags', before: null, after: ['a'] })

    expect(build([change], { config }).data('content/_index.yml').tags).toEqual(['a'])
    expect(() => build([{ ...change, after: ['a', 'b'] }], { config })).toThrow(/at most 1/)
  })

  it('clears a field with null', () => {
    expect(build([field({ after: null })]).data('content/_index.yml')).not.toHaveProperty('heroTitle')
  })

  it.each([
    ['null', null],
    ['no kind', {}],
    ['a numeric field', { ...field(), field: 3 }],
    ['no filename', { ...image(), filename: undefined }],
    ['no order', { kind: 'item-reorder', collection: 'posts', locale: 'en' }],
    ['a text draft flag', item('item-draft', 'second', { draft: 'yes' })],
  ])('names a malformed change rather than crashing: %s', (_name, change) => {
    expect(() => build([change])).toThrow(expect.objectContaining({ code: 'INVALID_CHANGE' }))
  })
})

describe('uploads', () => {
  it('refuses the image folder, and any folder in it, as a target', () => {
    for (const path of ['content', 'content/about']) {
      expect(() => build([image({ path })])).toThrow(/may only be written inside/)
    }
  })

  it('refuses anything a browser would run', () => {
    const html = Buffer.from('<script>alert(1)</script>').toString('base64')

    for (const path of ['content/x.html', 'content/x.svg', 'content/x.png']) {
      expect(() => build([image({ path, data: html })])).toThrow(/not a supported image/)
    }
    expect(() => build([image({ path: 'content/x.html' })])).toThrow(/not a supported image/)
  })

  it('refuses base64 that would not decode', () => {
    expect(() => build([image({ data: 'A' })])).toThrow(/not base64/)
  })

  it('drops dimensions that belonged to the previous picture', () => {
    const { data } = build([
      image({ filename: 'https://cdn.example.com/portrait.png', path: '', data: '', width: 0, height: 0 }),
    ])
    expect(data('content/about/_index.yml').aboutImg).toEqual({
      _type: 'image',
      src: 'https://cdn.example.com/portrait.png',
      alt: '',
    })
  })

  it('commits only the bytes when the node travels in another change', () => {
    const { files } = build([image({ field: 'gallery.0', uploadOnly: true })])
    expect(files.map((file) => file.path)).toEqual(['public/content/about/new.png'])
  })
})

describe('items', () => {
  it('knows only declared collections, not what every object inherits', () => {
    expect(() => build([{ ...item('item-delete', 'contact'), collection: 'constructor' }])).toThrow(
      /not declared in config/,
    )
  })

  it('works on an item kept in a .yaml file', () => {
    const files = { [`site/${POSTS}/old.yaml`]: 'title: Old\n' }

    expect(build([item('item-draft', 'old', { draft: true })], { files }).data(`${POSTS}/old.yaml`)).toEqual({
      title: 'Old',
      _draft: true,
    })
    expect(build([item('item-delete', 'old')], { files }).files).toEqual([
      { path: `${POSTS}/old.yaml`, delete: true },
    ])
  })

  it('replaces an item deleted in the same publish', () => {
    const { files, data } = build([
      field({ scope: '_collections/posts/second', field: 'title', after: 'Lost' }),
      item('item-delete', 'second'),
      item('item-create', 'second', { values: { title: 'Again' } }),
    ])
    expect(files).toHaveLength(1)
    expect(data(`${POSTS}/second.yml`)).toEqual({ title: 'Again' })
  })

  it('lets a deletion win over edits to the same item', () => {
    const { files } = build([
      item('item-delete', 'second'),
      field({ scope: '_collections/posts/second', field: 'title', after: 'b' }),
      item('item-draft', 'second', { draft: true }),
    ])
    expect(files).toEqual([{ path: `${POSTS}/second.yml`, delete: true }])
  })

  it('never brings an unknown item into being', () => {
    expect(() => build([item('item-draft', 'ghost', { draft: false })])).toThrow(/No item "ghost"/)
  })

  it('renames an item with its images, and carries edits under either address', () => {
    const { files, data } = build([
      field({ scope: '_collections/posts/hello-world', field: 'title', after: 'Renamed' }),
      item('item-rename', 'hello-world', { nextSlug: 'hi' }),
      item('item-draft', 'hi', { draft: true }),
      image({
        scope: '_collections/posts/hello-world',
        field: 'cover',
        path: 'content/_collections/posts/hello-world/new.png',
      }),
    ])

    expect(data(`${POSTS}/hi.yml`)).toMatchObject({ title: 'Renamed', _draft: true, cover: { src: 'new.png' } })
    expect(files.map(({ path, from, delete: gone }) => [path, from ?? (gone ? 'deleted' : 'written')])).toEqual([
      [`${POSTS}/hi.yml`, 'written'],
      [`public/${POSTS}/hi/cover.png`, `public/${POSTS}/hello-world/cover.png`],
      [`public/${POSTS}/hi/new.png`, 'written'],
      [`${POSTS}/hello-world.yml`, 'deleted'],
      [`public/${POSTS}/hello-world/cover.png`, 'deleted'],
    ])
  })

  it('refuses a taken address, but lets two items swap', () => {
    const rename = (slug: string, nextSlug: string) => item('item-rename', slug, { nextSlug })

    expect(() => build([rename('second', 'hidden')])).toThrow(/already exists/)

    const { files, data } = build([rename('second', 'hidden'), rename('hidden', 'second')])
    expect(files).toHaveLength(2)
    expect(data(`${POSTS}/second.yml`).title).toBe('Hidden')
    expect(data(`${POSTS}/hidden.yml`).title).toBe('Second post')
  })

  it('goes back to automatic order when the order is empty', () => {
    const files = {
      [`site/${POSTS}/second.yml`]: 'title: "Second"\n_order: 0\n',
      [`site/${POSTS}/hidden.yml`]: 'title: "Hidden"\n_order: 1\n',
    }
    const result = build([{ kind: 'item-reorder', collection: 'posts', locale: 'en', order: [] }], { files })

    // hello-world never had a position, so it is not touched.
    expect(result.files).toHaveLength(2)
    expect(result.data(`${POSTS}/second.yml`)).toEqual({ title: 'Second' })
  })
})

describe('an item somebody named by hand', () => {
  const files = { [`site/${POSTS}/My_Post.yml`]: 'title: Mine\n' }

  it('can be edited, hidden, reordered and deleted', () => {
    const { data } = build(
      [
        field({ scope: '_collections/posts/My_Post', field: 'title', after: 'Ours' }),
        item('item-draft', 'My_Post', { draft: true }),
        { kind: 'item-reorder', collection: 'posts', locale: 'en', order: ['second', 'My_Post'] },
      ],
      { files },
    )
    expect(data(`${POSTS}/My_Post.yml`)).toEqual({ title: 'Ours', _draft: true, _order: 1 })

    expect(build([item('item-delete', 'My_Post')], { files }).files).toEqual([
      { path: `${POSTS}/My_Post.yml`, delete: true },
    ])
    expect(build([item('item-rename', 'My_Post', { nextSlug: 'my-post' })], { files }).at(`${POSTS}/my-post.yml`)).toBeDefined()
  })

  it('does not loosen what a new address may be', () => {
    expect(() => build([item('item-create', 'My_New', { values: {} })])).toThrow(/not a valid slug/)
    expect(() => build([item('item-rename', 'second', { nextSlug: 'My_New' })])).toThrow(/not a valid slug/)
    expect(() => build([item('item-delete', '../My_Post')], { files })).toThrow(/not a valid slug/)
  })
})

describe('what a translation inherits', () => {
  const draft = (locale: string, slug: string, value: boolean) => item('item-draft', slug, { locale, draft: value })
  const de = (slug: string) => `content/de/_collections/posts/${slug}.yml`

  it('has to say it is not a draft when its original is', () => {
    const files = { [`site/${de('hidden')}`]: 'title: Versteckt\n' }
    expect(build([draft('de', 'hidden', false)], { files }).data(de('hidden'))).toEqual({
      title: 'Versteckt',
      _draft: false,
    })

    // The original itself, and a translation of something live, need no flag.
    expect(build([draft('en', 'hidden', false)]).data(`${POSTS}/hidden.yml`)).not.toHaveProperty('_draft')
    const live = { [`site/${de('second')}`]: 'title: Zwei\n_draft: true\n' }
    expect(build([draft('de', 'second', false)], { files: live }).data(de('second'))).toEqual({ title: 'Zwei' })
  })

  it('writes a position only where it differs from the original’s', () => {
    const files = {
      [`site/${POSTS}/second.yml`]: 'title: Second\n_order: 0\n',
      [`site/${POSTS}/hidden.yml`]: 'title: Hidden\n_order: 2\n',
    }
    const { files: written, data } = build(
      [{ kind: 'item-reorder', collection: 'posts', locale: 'de', order: ['second', 'hidden'] }],
      { files },
    )
    expect(written).toHaveLength(1)
    expect(data(de('hidden'))).toEqual({ _order: 1 })
  })
})

describe('conflicts', () => {
  const detect = (changes: unknown[], files?: Record<string, string>) =>
    build(changes, { detect: true, ...(files ? { files } : {}) })

  it('reports a field that changed underneath, and what it says now', () => {
    const { conflicts, files } = detect([field({ before: 'Older' })])
    expect(conflicts).toEqual([{ scope: '', locale: 'en', field: 'heroTitle', theirs: 'Hello!' }])
    expect(files).toEqual([])
  })

  it('is not bothered by a value that already reads that way', () => {
    expect(detect([field({ before: 'Older', after: 'Hello!' })]).conflicts).toEqual([])
  })

  it('reports an item that is gone, and accepts one already deleted', () => {
    expect(detect([item('item-draft', 'ghost', { draft: true })]).conflicts).toEqual([
      { scope: '_collections/posts/ghost', locale: 'en', field: null, theirs: null },
    ])
    expect(detect([item('item-delete', 'ghost')])).toMatchObject({ conflicts: [], files: [] })
  })

  it('starts a translation from the default locale’s value', () => {
    const translate = field({ scope: 'contact', locale: 'de', before: 'Contact', after: 'Kontakt' })
    const { conflicts, data } = detect([translate])
    expect(conflicts).toEqual([])
    expect(data('content/de/contact.yml')).toEqual({ heroTitle: 'Kontakt' })

    // Once there is a translation, it is what counts.
    expect(detect([translate], { 'site/content/de/contact.yml': 'heroTitle: Hallo\n' }).conflicts).toHaveLength(1)
  })

  it('starts the translation of an item too', () => {
    const { data } = detect([
      field({ scope: '_collections/posts/second', locale: 'de', field: 'title', before: 'Second post', after: 'Zweiter' }),
    ])
    expect(data('content/de/_collections/posts/second.yml')).toEqual({ title: 'Zweiter' })
  })
})

describe('comments survive structural edits', () => {
  it('keeps them on list entries that move, change or stay', () => {
    const source = [
      'links:',
      '  - label: Home # always first',
      '    href: /',
      '  # legal wants this one',
      '  - label: Imprint',
      '    href: /imprint',
      '',
    ].join('\n')

    const { at } = build(
      [
        field({
          scope: 'nav',
          field: 'links',
          before: [],
          after: [
            { label: 'Imprint', href: '/imprint' },
            { label: 'Start', href: '/' },
            { label: 'New', href: '/new' },
          ],
        }),
      ],
      { files: { 'site/content/nav.yml': source } },
    )

    const { content } = at('content/nav.yml')!
    expect(content).toContain('# legal wants this one')
    expect(parseContent(content!).links).toEqual([
      { label: 'Imprint', href: '/imprint' },
      { label: 'Start', href: '/' },
      { label: 'New', href: '/new' },
    ])
  })

  it('writes into a namespace that was left empty', () => {
    const { data } = build([field({ scope: 'x', field: 'hero.title', before: null, after: 'A\nB' })], {
      files: { 'site/content/x.yml': 'hero:\n' },
    })
    expect(data('content/x.yml')).toEqual({ hero: { title: 'A\nB' } })
  })
})

describe('a file that borrows with an anchor', () => {
  it('edits its own copy', () => {
    const { data } = build([field({ scope: 'x', field: 'b.title', before: 'A', after: 'B' })], {
      files: { 'site/content/x.yml': 'a: &a\n  title: A\nb: *a\n' },
    })
    expect(data('content/x.yml')).toEqual({ a: { title: 'A' }, b: { title: 'B' } })
  })
})

describe('commit messages', () => {
  it('takes a subject but not a trailer or a CI directive', () => {
    expect(commitSubject('[skip ci] Spring menu\n\nCo-authored-by: Boss <b@x>')).toBe('Spring menu')
    expect(commitSubject({})).toBeNull()

    const message = buildCommitMessage({
      summary: 'x',
      user: { login: 'j', name: 'J\nCo-authored-by: Boss <b@x>', email: null },
    })
    expect(message.match(/^Co-authored-by/gm)).toHaveLength(1)
  })
})
