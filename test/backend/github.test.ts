import { describe, expect, it, vi } from 'vitest'
import { GitHubBackend } from '../../src/backend/github.js'
import { StaticTokenProvider } from '../../src/backend/github-token.js'

interface Call {
  url: string
  method: string
  body: unknown
}

function makeBackend(overrides: Record<string, { status?: number; body: unknown }> = {}) {
  const calls: Call[] = []

  const routes: Record<string, { status?: number; body: unknown }> = {
    'GET /repos/org/site/git/ref/heads/main': { body: { object: { sha: 'head-sha' } } },
    'GET /repos/org/site/git/commits/head-sha': { body: { tree: { sha: 'tree-sha' } } },
    'POST /repos/org/site/git/blobs': { body: { sha: 'blob-sha' } },
    'POST /repos/org/site/git/trees': { body: { sha: 'new-tree' } },
    'POST /repos/org/site/git/commits': { body: { sha: 'new-commit', html_url: 'https://gh/commit' } },
    'PATCH /repos/org/site/git/refs/heads/main': { body: {} },
    ...overrides,
  }

  const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
    const url = String(input).replace('https://api.github.com', '')
    const method = init?.method ?? 'GET'
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined })

    const route = routes[`${method} ${url}`]
    if (!route) return new Response('not found', { status: 404 })

    return new Response(JSON.stringify(route.body), {
      status: route.status ?? 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as unknown as typeof fetch

  const backend = new GitHubBackend({
    repo: 'org/site',
    branch: 'main',
    tokens: new StaticTokenProvider('tok'),
    fetchImpl,
  })

  return { backend, calls }
}

describe('GitHubBackend', () => {
  it('reads the branch head', async () => {
    const { backend } = makeBackend()
    expect(await backend.headSha()).toBe('head-sha')
  })

  it('commits blobs, tree, commit and ref in order — one commit for many files', async () => {
    const { backend, calls } = makeBackend()

    const result = await backend.commit(
      [
        { path: 'content/a.yml', content: 'x: 1\n', encoding: 'utf-8' },
        { path: 'public/img.png', content: 'QUJD', encoding: 'base64' },
      ],
      'head-sha',
      'content: update a',
    )

    expect(result).toEqual({ ok: true, sha: 'new-commit', url: 'https://gh/commit' })

    const sequence = calls.map((call) => `${call.method} ${call.url}`)
    expect(sequence).toEqual([
      'GET /repos/org/site/git/ref/heads/main',
      'GET /repos/org/site/git/commits/head-sha',
      'POST /repos/org/site/git/blobs',
      'POST /repos/org/site/git/blobs',
      'POST /repos/org/site/git/trees',
      'POST /repos/org/site/git/commits',
      'PATCH /repos/org/site/git/refs/heads/main',
    ])

    const treeCall = calls.find((call) => call.url.endsWith('/git/trees'))!
    expect(treeCall.body).toMatchObject({ base_tree: 'tree-sha' })

    const commitCall = calls.find((call) => call.url.endsWith('/git/commits') && call.method === 'POST')!
    expect(commitCall.body).toMatchObject({ message: 'content: update a', parents: ['head-sha'] })
  })

  it('sends each blob with its declared encoding', async () => {
    const { backend, calls } = makeBackend()

    await backend.commit(
      [
        { path: 'a.yml', content: 'x', encoding: 'utf-8' },
        { path: 'b.png', content: 'QUJD', encoding: 'base64' },
      ],
      'head-sha',
      'msg',
    )

    const blobs = calls.filter((call) => call.url.endsWith('/git/blobs')).map((call) => call.body)
    expect(blobs).toEqual([
      { content: 'x', encoding: 'utf-8' },
      { content: 'QUJD', encoding: 'base64' },
    ])
  })

  it('encodes a deletion as a null tree entry', async () => {
    const { backend, calls } = makeBackend()
    await backend.commit([{ path: 'gone.yml', delete: true }], 'head-sha', 'msg')

    const treeCall = calls.find((call) => call.url.endsWith('/git/trees'))!
    expect((treeCall.body as { tree: unknown[] }).tree).toEqual([
      { path: 'gone.yml', mode: '100644', type: 'blob', sha: null },
    ])
    expect(calls.some((call) => call.url.endsWith('/git/blobs'))).toBe(false)
  })

  it('rejects rather than merges when the branch has moved', async () => {
    const { backend, calls } = makeBackend()

    const result = await backend.commit(
      [{ path: 'a.yml', content: 'x', encoding: 'utf-8' }],
      'stale-sha',
      'msg',
    )

    expect(result).toEqual({
      ok: false,
      code: 'STALE_BASE',
      error: 'The branch has moved since this session started.',
    })
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false)
  })

  it('never force-updates the ref', async () => {
    const { backend, calls } = makeBackend()
    await backend.commit([{ path: 'a.yml', content: 'x', encoding: 'utf-8' }], 'head-sha', 'msg')

    const patch = calls.find((call) => call.method === 'PATCH')!
    expect(patch.body).toMatchObject({ force: false })
  })

  it('reports a backend failure instead of throwing', async () => {
    const { backend } = makeBackend({
      'POST /repos/org/site/git/blobs': { status: 403, body: { message: 'no' } },
    })

    const result = await backend.commit(
      [{ path: 'a.yml', content: 'x', encoding: 'utf-8' }],
      'head-sha',
      'msg',
    )

    expect(result).toMatchObject({ ok: false, code: 'BACKEND_ERROR' })
  })

  it('refuses an empty changeset', async () => {
    const { backend } = makeBackend()
    expect(await backend.commit([], 'head-sha', 'msg')).toMatchObject({ ok: false })
  })

  it('lists blobs under a prefix', async () => {
    const { backend } = makeBackend({
      'GET /repos/org/site/git/trees/main?recursive=1': {
        body: {
          tree: [
            { path: 'content/a.yml', type: 'blob' },
            { path: 'content/dir', type: 'tree' },
            { path: 'app/page.tsx', type: 'blob' },
          ],
        },
      },
    })

    expect(await backend.list('content')).toEqual(['content/a.yml'])
  })
})
