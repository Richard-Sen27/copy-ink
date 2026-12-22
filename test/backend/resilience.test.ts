import { describe, expect, it, vi } from 'vitest'
import { GitHubAuthProvider } from '../../src/auth/github.js'
import { isAllowed } from '../../src/auth/types.js'
import { fetchGitHub } from '../../src/backend/github-http.js'
import { GitHubBackend } from '../../src/backend/github.js'
import { LocalBackend } from '../../src/backend/local.js'
import { memoryFs } from '../../src/core/fs.js'
import { fakeGitHub } from '../helpers/github.js'

const write = [{ path: 'a.yml', content: 'a: 1\n', encoding: 'utf-8' as const }]

function setup(tokens = { token: async () => 't' } as { token(): Promise<string>; invalidate?(): void }) {
  const github = fakeGitHub({ 'a.yml': 'a: 0\n' })
  const backend = new GitHubBackend({ repo: 'o/r', branch: 'main', tokens, fetchImpl: github.fetchImpl })
  return { github, backend }
}

describe('GitHub misbehaving', () => {
  it('stops waiting', async () => {
    const hang = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener('abort', () => reject(init.signal!.reason))
      })) as unknown as typeof fetch

    await expect(fetchGitHub(hang, 'https://x.test', {}, 10)).rejects.toThrow(/did not answer in time/)
  })

  // The second is what GitHub says when both updates arrive at the same moment.
  it.each(['Update is not a fast forward', 'Reference cannot be updated'])(
    'reports a lost race as a stale base, not as a failure: %s',
    async (refusal) => {
      const { github, backend } = setup()
      const base = github.head()
      github.hooks.refusal = refusal
      github.hooks.beforePatch = () => github.push({ b: '1' })

      expect(await backend.commit(write, base, 'm')).toMatchObject({ ok: false, code: 'STALE_BASE' })
    },
  )

  it('reports a branch that may not be updated, rather than trying forever', async () => {
    const { github, backend } = setup()
    github.hooks.respond = (method) =>
      method === 'PATCH' ? Response.json({ message: 'Reference cannot be updated' }, { status: 422 }) : null

    expect(await backend.commit(write, github.head(), 'm')).toMatchObject({
      code: 'BACKEND_ERROR',
      error: expect.stringContaining('cannot be updated'),
    })
  })

  it('counts a commit that landed though the answer got lost', async () => {
    const { github, backend } = setup()
    const flaky = new GitHubBackend({
      repo: 'o/r',
      branch: 'main',
      tokens: { token: async () => 't' },
      fetchImpl: (async (url: string, init: RequestInit) => {
        const response = await github.fetchImpl(url, init)
        if (init.method === 'PATCH') throw new TypeError('socket hang up')
        return response
      }) as unknown as typeof fetch,
    })

    expect(await flaky.commit(write, github.head(), 'm')).toMatchObject({ ok: true })
    expect(await backend.headSha()).toBe(github.head())
  })

  it('gets a new token once when the old one is refused', async () => {
    let token = 'old'
    const { github, backend } = setup({ token: async () => token, invalidate: () => (token = 'new') })
    github.hooks.respond = () => (token === 'old' ? Response.json({ message: 'Bad credentials' }, { status: 401 }) : null)

    expect(await backend.headSha()).toBe(github.head())
  })

  it('waits out a short rate limit and explains a long one', async () => {
    const { github, backend } = setup()
    const limited = (seconds: string) => new Response('{}', { status: 403, headers: { 'retry-after': seconds } })

    let once = true
    github.hooks.respond = () => (once ? ((once = false), limited('0')) : null)
    expect(await backend.headSha()).toBe(github.head())

    github.hooks.respond = () => limited('600')
    await expect(backend.headSha()).rejects.toThrow(/Try again in 10 minutes/)
  })

  it('walks a tree too large to list at once', async () => {
    const { github, backend } = setup()
    const head = github.head()
    github.hooks.respond = (method, path) => {
      if (method !== 'GET' || !path.startsWith('/git/trees/')) return null
      if (path.endsWith(head)) {
        return Response.json({ truncated: true, tree: [{ path: 'dir', type: 'tree', sha: 'sub' }] })
      }
      return Response.json({ tree: [{ path: 'b/c.yml', type: 'blob', sha: 'x' }] })
    }

    expect([...(await backend.snapshot()).files]).toEqual([['dir/b/c.yml', 'x']])
  })
})

describe('GitHub accounts', () => {
  it('finds the allowlisted address behind a different public one', async () => {
    const auth = new GitHubAuthProvider({
      clientId: 'a',
      clientSecret: 'b',
      fetchImpl: vi.fn(async (url: string) =>
        Response.json(
          url.endsWith('/emails')
            ? [
                { email: 'unverified@x.com', primary: false, verified: false },
                { email: 'client@example.com', primary: true, verified: true },
              ]
            : { login: 'x', name: null, email: 'public@other.com', avatar_url: null },
        ),
      ) as unknown as typeof fetch,
    })

    const user = (await auth.getUser('t'))!
    expect(user.email).toBe('public@other.com')
    expect(isAllowed(user, ['client@example.com'])).toBe(true)
    expect(isAllowed(user, ['unverified@x.com'])).toBe(false)
  })
})

describe('LocalBackend writes all or nothing', () => {
  const start = { 'site/a.yml': 'old', 'site/b.yml': 'old', 'site/public/content/x.png': 'x' }

  it('checks everything before the first write', async () => {
    const fs = memoryFs(start)
    const backend = new LocalBackend({ root: 'site', fs })

    await expect(
      backend.commit([...write, { path: 'x.png', content: 'A', encoding: 'base64' }]),
    ).rejects.toThrow()
    await expect(
      backend.commit([...write, { path: 'public/content', content: 'AAAA', encoding: 'base64' }]),
    ).rejects.toThrow(/is a folder/)
    expect(Object.fromEntries(fs.files)).toEqual(start)
  })

  it('puts everything back when a write fails halfway', async () => {
    const fs = memoryFs(start)
    const onWrite = vi.fn()
    let renames = 0
    const failing = {
      ...fs,
      rename: (from: string, to: string) => {
        if ((renames += 1) === 2) throw new Error('disk full')
        fs.rename(from, to)
      },
    }

    const result = await new LocalBackend({ root: 'site', fs: failing, onWrite }).commit([
      ...write,
      { path: 'b.yml', content: 'new', encoding: 'utf-8' },
    ])

    expect(result).toMatchObject({ ok: false, code: 'BACKEND_ERROR' })
    expect(onWrite).not.toHaveBeenCalled()
    const text = Object.fromEntries([...fs.files.keys()].map((path) => [path, fs.readFile(path)]))
    expect(text).toEqual(start)
  })

  it('swaps two files through `from`', async () => {
    const fs = memoryFs({ 'site/a': '1', 'site/b': '2' })
    await new LocalBackend({ root: 'site', fs }).commit([
      { path: 'a', from: 'b' },
      { path: 'b', from: 'a' },
    ])
    expect([fs.readFile('site/a'), fs.readFile('site/b')]).toEqual(['2', '1'])
  })
})
