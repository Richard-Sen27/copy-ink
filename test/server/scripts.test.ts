import { afterEach, describe, expect, it } from 'vitest'
import type { ContentBackend } from '../../src/backend/types.js'
import { editorBootConfig } from '../../src/server/scripts.js'
import { resetServices, setServices } from '../../src/server/services.js'
import { baseConfig, createTestRuntime, defaultFiles } from '../helpers/runtime.js'

const MANIFEST = JSON.stringify({
  version: 1,
  generatedFrom: 'app',
  entries: [],
  collectionRoutes: [{ collection: 'posts', pattern: '/blog/[slug]' }],
})

// The backend is only asked for a base SHA; a stub keeps the test off git.
const backend: ContentBackend = {
  name: 'stub',
  read: async () => new Uint8Array(),
  list: async () => [],
  headSha: async () => 'base-sha',
  commit: async () => ({ ok: true, sha: 'x' }),
}

afterEach(() => {
  resetServices()
})

async function boot(files: Record<string, string> = {}, editing = true) {
  setServices({ backend })
  createTestRuntime({ files: { ...defaultFiles, ...files }, editing, path: '/about' })
  return editorBootConfig()
}

describe('editorBootConfig', () => {
  it('gives a visitor nothing at all', async () => {
    expect(await boot({}, false)).toBeNull()
  })

  it('tells the editor where a collection’s items are rendered', async () => {
    const config = await boot({ 'site/.copy-ink/manifest.json': MANIFEST })

    expect(config?.collections).toEqual([
      expect.objectContaining({ name: 'posts', route: '/blog/[slug]' }),
    ])
  })

  it('labels options in the language of the page', async () => {
    const kind = { type: 'select', options: [{ value: 'a', label: 'One', labels: { de: 'Eins' } }] } as const
    const collections = { things: { path: '_collections/things', slugFrom: 'title', fields: { title: { type: 'text' }, kind } } } as const
    setServices({ backend })
    createTestRuntime({ config: { ...baseConfig, collections }, editing: true, path: '/de/about' })

    expect((await editorBootConfig())?.collections[0]?.fields.kind).toEqual({
      type: 'select',
      options: [{ value: 'a', label: 'Eins' }],
    })
  })

  it('leaves the route null when nothing has been scanned yet', async () => {
    const config = await boot()

    expect(config?.collections[0]?.route).toBeNull()
  })

  it('carries the current route and the session it booted for', async () => {
    const config = await boot()

    expect(config?.scope).toBe('about')
    expect(config?.locale).toBe('en')
    expect(config?.user.login).toBe('jane')
    expect(config?.baseSha).toBe('base-sha')
  })
})
