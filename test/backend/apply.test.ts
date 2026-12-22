import { describe, expect, it } from 'vitest'
import { buildCommitMessage, buildFileChanges } from '../../src/backend/apply.js'
import { resolveConfig } from '../../src/config/resolve.js'
import { ContentStore } from '../../src/content/store.js'
import { CopyInkError } from '../../src/core/errors.js'
import { memoryFs } from '../../src/core/fs.js'
import { parseContent } from '../../src/core/yaml.js'
import type { Change } from '../../src/editor/types.js'
import { baseConfig, defaultFiles } from '../helpers/runtime.js'

const config = resolveConfig(baseConfig).config

function makeContext(extra: Record<string, string> = {}) {
  const fs = memoryFs({ ...defaultFiles, ...extra })
  const store = new ContentStore({ root: 'site', config, fs, cache: false })
  return { store, config, fs }
}

const build = (changes: Change[], extra?: Record<string, string>) => {
  const ctx = makeContext(extra)
  return { ...buildFileChanges(changes, ctx), ctx }
}

const fieldChange = (over: Partial<Extract<Change, { kind: 'field' }>> = {}): Change => ({
  kind: 'field',
  scope: 'about',
  locale: 'en',
  field: 'heroTitle',
  before: 'About us',
  after: 'About the team',
  ...over,
})

describe('buildFileChanges for fields', () => {
  it('writes the edit back to the resolved file', () => {
    const { files } = build([fieldChange()])

    expect(files).toHaveLength(1)
    expect(files[0]?.path).toBe('content/about/_index.yml')
    expect(parseContent(files[0]!.content!).heroTitle).toBe('About the team')
  })

  it('collapses several edits to one file into a single blob', () => {
    const { files } = build([
      fieldChange({ field: 'heroTitle', after: 'One' }),
      fieldChange({ field: 'hero.subtitle', before: null, after: 'Two' }),
    ])

    expect(files).toHaveLength(1)
    const data = parseContent(files[0]!.content!)
    expect(data.heroTitle).toBe('One')
    expect(data.hero).toEqual({ subtitle: 'Two' })
  })

  it('writes each locale to its own file', () => {
    const { files } = build([
      fieldChange({ locale: 'en', scope: '' }),
      fieldChange({ locale: 'de', scope: '' }),
    ])

    expect(files.map((file) => file.path).sort()).toEqual([
      'content/_index.yml',
      'content/de/_index.yml',
    ])
  })

  it('preserves the developer’s comments', () => {
    const { files } = build([fieldChange({ scope: '', field: 'heroTitle', after: 'Hi!' })], {
      'site/content/_index.yml': '# Keep the hero short.\nheroTitle: "Hello!"\n',
    })

    expect(files[0]?.content).toContain('# Keep the hero short.')
    expect(files[0]?.content).toContain('Hi!')
  })

  it('creates a file that does not exist yet', () => {
    const { files } = build([fieldChange({ scope: 'brand-new', before: null, after: 'Fresh' })])

    expect(files[0]?.path).toBe('content/brand-new.yml')
    expect(parseContent(files[0]!.content!).heroTitle).toBe('Fresh')
  })
})

describe('buildFileChanges for images', () => {
  const imageChange: Change = {
    kind: 'image',
    scope: 'about',
    locale: 'en',
    field: 'aboutImg',
    before: 'hero.png',
    path: 'content/about/new-hero.png',
    filename: 'new-hero.png',
    width: 900,
    height: 500,
    alt: 'A new photo',
    data: 'iVBORw0KGgoAAAANSUhEUg==',
  }

  it('commits the image and the YAML that references it together', () => {
    const { files } = build([imageChange])

    expect(files).toHaveLength(2)

    const yaml = files.find((file) => file.path.endsWith('.yml'))!
    const binary = files.find((file) => file.path.endsWith('.png'))!

    expect(binary.path).toBe('public/content/about/new-hero.png')
    expect(binary.encoding).toBe('base64')
    expect(binary.content).toBe('iVBORw0KGgoAAAANSUhEUg==')

    expect(parseContent(yaml.content!).aboutImg).toEqual({
      _type: 'image',
      src: 'new-hero.png',
      alt: 'A new photo',
      width: 900,
      height: 500,
    })
  })

  it('writes only the YAML for an alt-text-only edit', () => {
    const { files } = build([
      { ...imageChange, path: '', data: '', filename: 'hero.png', width: 0, height: 0, alt: 'Just alt' },
    ])

    expect(files).toHaveLength(1)
    expect(parseContent(files[0]!.content!).aboutImg).toMatchObject({
      src: 'hero.png',
      alt: 'Just alt',
      // Existing dimensions survive an edit that does not supply new ones.
      width: 1200,
      height: 800,
    })
  })

  it('lands an image edit and a text edit on one page in one blob plus the binary', () => {
    const { files } = build([fieldChange(), imageChange])

    expect(files.filter((file) => file.path.endsWith('.yml'))).toHaveLength(1)
    expect(files.filter((file) => file.path.endsWith('.png'))).toHaveLength(1)
  })
})

describe('buildFileChanges for collection items', () => {
  it('creates a new item file', () => {
    const { files } = build([
      {
        kind: 'item-create',
        collection: 'posts',
        locale: 'en',
        slug: 'third-post',
        values: { title: 'Third post', date: '2026-04-01' },
      },
    ])

    expect(files[0]?.path).toBe('content/_collections/posts/third-post.yml')
    expect(parseContent(files[0]!.content!)).toMatchObject({ title: 'Third post' })
  })

  it('refuses to overwrite an existing slug', () => {
    expect(() =>
      build([
        { kind: 'item-create', collection: 'posts', locale: 'en', slug: 'hello-world', values: {} },
      ]),
    ).toThrow(CopyInkError)
  })

  it('deletes an item and its images together', () => {
    const { files } = build([
      { kind: 'item-delete', collection: 'posts', locale: 'en', slug: 'hello-world' },
    ])

    expect(files.map((file) => file.path).sort()).toEqual([
      'content/_collections/posts/hello-world.yml',
      'public/content/_collections/posts/hello-world/cover.png',
    ])
    expect(files.every((file) => file.delete === true)).toBe(true)
  })

  it('sets _draft when an item is hidden', () => {
    const { files } = build([
      { kind: 'item-draft', collection: 'posts', locale: 'en', slug: 'hello-world', draft: true },
    ])

    expect(parseContent(files[0]!.content!)._draft).toBe(true)
  })

  it('removes _draft when an item is published, rather than writing false', () => {
    const { files } = build([
      { kind: 'item-draft', collection: 'posts', locale: 'en', slug: 'hidden', draft: false },
    ])

    const data = parseContent(files[0]!.content!)
    expect('_draft' in data).toBe(false)
    expect(files[0]!.content).not.toContain('_draft')
  })

  it('writes _order across the collection on reorder', () => {
    const { files } = build([
      {
        kind: 'item-reorder',
        collection: 'posts',
        locale: 'en',
        order: ['second', 'hello-world'],
      },
    ])

    const second = files.find((file) => file.path.includes('second'))!
    const hello = files.find((file) => file.path.includes('hello-world'))!

    expect(parseContent(second.content!)._order).toBe(0)
    expect(parseContent(hello.content!)._order).toBe(1)
  })

  it('ignores an unknown slug in a reorder', () => {
    const { files } = build([
      { kind: 'item-reorder', collection: 'posts', locale: 'en', order: ['ghost', 'second'] },
    ])

    expect(files.every((file) => !file.path.includes('ghost'))).toBe(true)
  })
})

describe('commit summary and message', () => {
  it('names the page that changed', () => {
    expect(build([fieldChange({ scope: 'about' })]).summary).toBe('update about')
    expect(build([fieldChange({ scope: '' })]).summary).toBe('update home page')
    expect(build([fieldChange({ scope: '_global' })]).summary).toBe('update site-wide content')
  })

  it('counts once several pages change', () => {
    const { summary } = build([
      fieldChange({ scope: 'about' }),
      fieldChange({ scope: 'contact' }),
      fieldChange({ scope: '' }),
    ])

    expect(summary).toBe('update 3 pages')
  })

  it('attributes the edit in the body, since the App makes the commit', () => {
    const message = buildCommitMessage({
      summary: 'update About page',
      user: { login: 'jane', name: 'Jane Client', email: 'jane@example.com' },
    })

    expect(message).toContain('content: update About page')
    expect(message).toContain('Edited by Jane Client <jane@example.com> via copy-ink')
    expect(message).toContain('Co-authored-by: Jane Client <jane@example.com>')
  })

  it('falls back to a noreply address when the profile hides the email', () => {
    const message = buildCommitMessage({
      summary: 'update',
      user: { login: 'jane', name: null, email: null },
    })

    expect(message).toContain('jane <jane@users.noreply.github.com>')
  })
})
