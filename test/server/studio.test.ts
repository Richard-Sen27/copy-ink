import { describe, expect, it } from 'vitest'
import type { CopyInkConfig } from '../../src/config/index.js'
import { studioIndex } from '../../src/server/studio.js'
import { baseConfig, createTestRuntime } from '../helpers/runtime.js'

const entry = (component: string, scope: string, field: string) => ({
  component,
  scope,
  field,
  collection: null,
})

function page(scope: string, options: { files?: Record<string, string>; config?: CopyInkConfig; entries?: unknown[] }) {
  const runtime = createTestRuntime({
    ...(options.config ? { config: options.config } : {}),
    files: {
      ...options.files,
      'site/.copy-ink/manifest.json': JSON.stringify({ version: 1, entries: options.entries ?? [] }),
    },
  })
  const index = studioIndex(runtime, { store: runtime.store, sha: null, current: true }, 'en')
  return index.pages.find((candidate) => candidate.scope === scope)
}

describe('studioIndex pages', () => {
  it('infers lists, and leaves alone what it cannot describe', () => {
    const fields = page('nav', {
      files: { 'site/content/nav.yml': 'links:\n  - label: Home\nodd:\n  - 1\n  - a\n' },
    })!.fields

    expect(fields).toEqual([
      expect.objectContaining({ field: 'links', schema: { type: 'list', of: { fields: { label: { type: 'text' } } } }, locked: false }),
      expect.objectContaining({ field: 'odd', schema: null, locked: true }),
    ])
  })

  it('takes names, types and locks from the config', () => {
    const config: CopyInkConfig = {
      ...baseConfig,
      pages: {
        contact: {
          label: 'Get in touch',
          fields: {
            heroTitle: { type: 'text', label: 'Heading', editable: false },
            tags: { type: 'list', of: { type: 'text' } },
          },
        },
      },
    }
    const contact = page('contact', { config })!

    expect(contact.label).toBe('Get in touch')
    expect(contact.fields).toEqual([
      expect.objectContaining({ field: 'heroTitle', label: 'Heading', locked: true }),
      expect.objectContaining({ field: 'legalNotice' }),
      expect.objectContaining({ field: 'tags', value: null, schema: { type: 'list', of: { type: 'text' } } }),
    ])
  })

  it('labels options in the language being edited', () => {
    const kind = { type: 'select', options: [{ value: 'a', label: 'One', labels: { de: 'Eins' } }] } as const
    const config: CopyInkConfig = {
      ...baseConfig,
      pages: { contact: { fields: { kind } } },
      collections: { ...baseConfig.collections, things: { path: '_collections/things', slugFrom: 'title', fields: { title: { type: 'text' }, kind } } },
    }
    const runtime = createTestRuntime({ config })

    for (const [locale, label] of [['de', 'Eins'], ['en', 'One']] as const) {
      const index = studioIndex(runtime, { store: runtime.store, sha: null, current: true }, locale)
      const schemas = [
        index.pages.find((candidate) => candidate.scope === 'contact')!.fields.find((field) => field.field === 'kind')!.schema,
        index.collections.find((collection) => collection.name === 'things')!.fields.kind,
      ]
      for (const schema of schemas) expect(schema).toEqual({ type: 'select', options: [{ value: 'a', label }] })
    }
  })

  it('offers what the page renders but no file says yet', () => {
    const entries = [
      entry('Copy.Rich', 'fresh', 'body'),
      entry('Copy.Image', 'fresh', 'photo'),
      entry('Copy', 'about', 'aboutImg.alt'),
      entry('Copy.Rich', 'about', 'heroTitle'),
    ]

    expect(page('fresh', { entries })!.fields.map(({ field, schema }) => [field, schema?.type])).toEqual([
      ['body', 'richtext'],
      ['photo', 'image'],
    ])

    const about = page('about', { entries })!.fields
    expect(about[0]).toMatchObject({ field: 'heroTitle', schema: { type: 'richtext' } })
    expect(about.map(({ field }) => field)).not.toContain('aboutImg.alt')
  })
})
