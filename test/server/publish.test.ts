import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocalAuthProvider } from '../../src/auth/local.js'
import { GitHubBackend } from '../../src/backend/github.js'
import type { FieldChange } from '../../src/editor/types.js'
import { createCopyInkHandler } from '../../src/server/handler.js'
import { resetRuntime } from '../../src/server/runtime.js'
import { editorBootConfig } from '../../src/server/scripts.js'
import { resetServices, setServices } from '../../src/server/services.js'
import { SESSION_COOKIE } from '../../src/server/session.js'
import { fakeGitHub } from '../helpers/github.js'
import { createTestRuntime, defaultFiles, testUser } from '../helpers/runtime.js'

const HOME = 'content/_index.yml'

/** The branch starts out as exactly what the site was built from. */
const deployed = Object.fromEntries(
  Object.entries(defaultFiles).map(([path, content]) => [path.replace(/^site\//, ''), content]),
)

let github: ReturnType<typeof fakeGitHub>
let handler: ReturnType<typeof createCopyInkHandler>
let cookie: string

beforeEach(async () => {
  const runtime = createTestRuntime({ editing: true })
  github = fakeGitHub(deployed)
  setServices({
    backend: new GitHubBackend({
      repo: 'o/r',
      branch: 'main',
      tokens: { token: async () => 't' },
      fetchImpl: github.fetchImpl,
    }),
    auth: new LocalAuthProvider(),
  })
  handler = createCopyInkHandler(runtime)
  cookie = `${SESSION_COOKIE}=${(await runtime.sessions.create(testUser, 't')).id}`
})

afterEach(() => {
  resetServices()
  resetRuntime()
  vi.restoreAllMocks()
})

const get = async (path: string) => {
  const response = await handler.GET(
    new Request(`https://site.test/api/copy-ink${path}`, { headers: { cookie } }),
  )
  return { status: response.status, body: await response.json() }
}

const publish = async (body: unknown, headers: Record<string, string> = {}) => {
  const response = await handler.POST(
    new Request('https://site.test/api/copy-ink/publish', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
  return { status: response.status, body: await response.json() }
}

const edit = (field: string, before: string, after: string): FieldChange => ({
  kind: 'field',
  scope: '',
  locale: 'en',
  field,
  before,
  after,
})

const title = edit('heroTitle', 'Hello!', 'FIRST')
const subtitle = edit('hero.subtitle', 'We make things.', 'SECOND')

describe('publishing against the branch, not the deployed files', () => {
  it('keeps the first publish when a second follows before the deploy', async () => {
    await publish({ baseSha: null, changes: [title] })
    // A reload in between: the page boots afresh from the same old deployment.
    const second = await publish({ baseSha: (await editorBootConfig())!.baseSha, changes: [subtitle] })

    expect(second.body).toMatchObject({ ok: true, commitSha: github.head() })
    expect(github.file(HOME)).toContain('FIRST')
    expect(github.file(HOME)).toContain('SECOND')
  })

  it('accepts a second publish from the same page, and one after an unrelated push', async () => {
    const baseSha = github.head()
    await publish({ baseSha, changes: [title] })
    github.push({ 'app/page.tsx': 'export {}' })

    expect((await publish({ baseSha, changes: [subtitle] })).status).toBe(200)
    expect(github.file('app/page.tsx')).toBe('export {}')
  })

  it('stops at a field somebody else changed, and says what it says now', async () => {
    github.push({ [HOME]: 'heroTitle: "Theirs"\nhero:\n  subtitle: "We make things."\n' })

    expect(await publish({ baseSha: null, changes: [title] })).toEqual({
      status: 409,
      body: {
        ok: false,
        code: 'STALE_BASE',
        error: expect.any(String),
        conflicts: [{ scope: '', locale: 'en', field: 'heroTitle', theirs: 'Theirs' }],
      },
    })
    expect((await publish({ baseSha: null, changes: [subtitle] })).status).toBe(200)
    expect(github.file(HOME)).toContain('Theirs')
  })

  it('looks again after losing a race for the branch', async () => {
    let races = 1
    github.hooks.beforePatch = () => {
      if (races-- > 0) github.push({ 'content/other.yml': 'a: 1\n' })
    }

    expect((await publish({ baseSha: null, changes: [title] })).status).toBe(200)
    expect(github.paths()).toContain('content/other.yml')
    expect(github.file(HOME)).toContain('FIRST')
  })

  it('gives up on a branch that never holds still', async () => {
    let pushes = 0
    github.hooks.beforePatch = () => github.push({ 'content/other.yml': `a: ${(pushes += 1)}\n` })

    const { status, body } = await publish({ baseSha: null, changes: [title] })
    expect(status).toBe(409)
    expect(body.code).toBe('STALE_BASE')
    expect(pushes).toBe(4)
  })

  it('makes no commit when everything is already so', async () => {
    await publish({ baseSha: null, changes: [title] })
    const head = github.head()

    expect((await publish({ baseSha: null, changes: [title] })).body).toEqual({ ok: true, commitSha: head })
    expect(github.head()).toBe(head)
  })

  it('moves a renamed item’s images without touching their bytes', async () => {
    await publish({
      baseSha: null,
      changes: [{ kind: 'item-rename', collection: 'posts', locale: 'en', slug: 'hello-world', nextSlug: 'hi' }],
    })

    expect(github.file('public/content/_collections/posts/hi/cover.png')).toBe('binary')
    expect(github.paths().filter((path) => path.includes('hello-world'))).toEqual([])
    expect(github.requests.filter((request) => request === 'POST /git/blobs')).toHaveLength(1)
  })

  it('always attributes the commit', async () => {
    await publish({ baseSha: null, changes: [title], message: '[skip ci] Spring\n\nCo-authored-by: Boss <b@x>' })

    expect(github.message()).toMatch(/^content: Spring\n/)
    expect(github.message()).toContain('Co-authored-by: Jane Client <jane@example.com>')
    expect(github.message()).not.toMatch(/skip ci|Boss/)
  })
})

describe('reading', () => {
  it('serves what is on the branch, fetching only what the deployment lacks', async () => {
    await publish({ baseSha: null, changes: [title] })
    github.requests.length = 0

    expect((await get('/content?scope=&locale=en')).body.data.heroTitle).toBe('FIRST')
    expect(github.requests.filter((request) => request.startsWith('GET /git/blobs'))).toHaveLength(1)

    await get('/content?scope=about&locale=en')
    expect(github.requests.at(-1)).toBe('GET /git/ref/heads/main')
  })

  it('fills in the default locale and marks what it filled', async () => {
    const { body } = await get('/content?scope=&locale=de')
    expect(body.data).toEqual({ heroTitle: 'Hallo!', hero: { subtitle: 'We make things.' } })
    expect(body.inherited).toEqual(['hero.subtitle'])
  })

  it('does not call an unfinished line inherited', async () => {
    github.push({ 'content/x.yml': 'title:\n' })
    expect((await get('/content?scope=x&locale=en')).body).toMatchObject({ exists: true, inherited: [] })
  })

  it('does not make a page wait for GitHub', async () => {
    expect((await editorBootConfig())!.baseSha).toBeNull()
    expect(github.requests).toEqual([])
  })
})

describe('GET /collections', () => {
  it('lists what is not translated yet, marked as such', async () => {
    const { body } = await get('/collections?collection=posts&locale=de')
    expect(body.items.find((entry: { slug: string }) => entry.slug === 'second')).toMatchObject({
      translated: false,
      inherited: ['title', 'date', 'body'],
    })
  })
})

describe('GET /studio', () => {
  it('describes every page with its fields', async () => {
    const { body } = await get('/studio?locale=en')
    expect(body.sha).toBe(github.head())

    const page = (scope: string) => body.pages.find((entry: { scope: string }) => entry.scope === scope)
    expect(page('')).toMatchObject({ label: 'Home page', href: '/' })
    expect(page('_global')).toMatchObject({ label: 'Site-wide content', href: null })
    expect(page('contact').fields).toEqual([
      { field: 'heroTitle', label: 'Hero title', schema: { type: 'text' }, value: 'Contact', inherited: false, locked: false },
      expect.objectContaining({ field: 'legalNotice', locked: true }),
    ])
    expect(page('about').fields[1]).toMatchObject({ field: 'aboutImg', schema: { type: 'image' } })
  })

  it('describes collections with their items', async () => {
    const [posts] = (await get('/studio?locale=en')).body.collections
    expect(posts).toMatchObject({ name: 'posts', label: 'Blog posts', manualOrder: false, route: null })

    const hidden = posts.items.find((entry: { slug: string }) => entry.slug === 'hidden')
    expect(hidden).toMatchObject({ title: 'Hidden', status: 'hidden', translated: true })
    expect(hidden.values).not.toHaveProperty('_draft')
  })

  it('shows what is not translated yet', async () => {
    const { body } = await get('/studio?locale=de')
    const home = body.pages.find((entry: { scope: string }) => entry.scope === '')

    expect(home.href).toBe('/de')
    expect(home.fields).toEqual([
      expect.objectContaining({ field: 'heroTitle', value: 'Hallo!', inherited: false }),
      expect.objectContaining({ field: 'hero.subtitle', value: 'We make things.', inherited: true }),
    ])
    expect(body.collections[0].items[0]).toMatchObject({
      translated: false,
      inherited: expect.arrayContaining(['title']),
    })
  })
})

describe('what a publish request may look like', () => {
  it('answers a malformed body with a 400', async () => {
    const inside = { ...title, field: 'heroTitle.x', before: null }
    for (const body of ['null', '{', '[]', { changes: [null] }, { changes: [inside] }]) {
      expect((await publish(body)).status).toBe(400)
    }
  })

  it('refuses a request another origin made', async () => {
    const body = { baseSha: null, changes: [title] }

    expect((await publish(body, { 'sec-fetch-site': 'same-site' })).status).toBe(403)
    expect((await publish(body, { origin: 'https://evil.site.test' })).status).toBe(403)
    expect((await publish(body, { origin: 'https://site.test' })).status).toBe(200)
    expect((await publish(body, { 'sec-fetch-site': 'same-origin', origin: 'https://proxied' })).status).toBe(200)
  })

  it('keeps an unexpected error to the server log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    setServices({
      auth: new LocalAuthProvider(),
      backend: {
        name: 'x',
        read: async () => new Uint8Array(),
        list: async () => [],
        headSha: async () => null,
        commit: async () => {
          throw new Error("EISDIR: open '/srv/secret/path'")
        },
      },
    })

    const { status, body } = await publish({ baseSha: null, changes: [title] })
    expect(status).toBe(500)
    expect(JSON.stringify(body)).not.toContain('/srv')
    expect(log).toHaveBeenCalled()
  })
})
