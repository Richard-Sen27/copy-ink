import { describe, expect, it, vi } from 'vitest'
import { ApiError, EditorApi } from '../../src/editor/api.js'

function fakeFetch(response: { status?: number; body?: unknown }) {
  return vi.fn(async () =>
    new Response(response.body === undefined ? '' : JSON.stringify(response.body), {
      status: response.status ?? 200,
      headers: { 'content-type': 'application/json' },
    }),
  ) as unknown as typeof fetch
}

describe('EditorApi', () => {
  it('requests content for a scope and locale', async () => {
    const impl = fakeFetch({ body: { scope: 'about', locale: 'de', data: {}, exists: true } })
    const api = new EditorApi('/api/copy-ink', impl)

    await api.content('about', 'de')

    expect(impl).toHaveBeenCalledWith(
      '/api/copy-ink/content?scope=about&locale=de',
      expect.objectContaining({ credentials: 'same-origin' }),
    )
  })

  it('encodes a scope containing slashes', async () => {
    const impl = fakeFetch({ body: {} })
    await new EditorApi('/api/copy-ink', impl).content('_collections/posts/hello', 'en')

    expect(impl).toHaveBeenCalledWith(
      expect.stringContaining('scope=_collections%2Fposts%2Fhello'),
      expect.anything(),
    )
  })

  it('posts a publish request as JSON', async () => {
    const impl = fakeFetch({ body: { ok: true, commitSha: 'abc' } })
    const api = new EditorApi('/api/copy-ink', impl)

    const result = await api.publish({ changes: [], baseSha: 'base' })

    expect(result).toEqual({ ok: true, commitSha: 'abc' })
    expect(impl).toHaveBeenCalledWith(
      '/api/copy-ink/publish',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ changes: [], baseSha: 'base' }) }),
    )
  })

  it('throws ApiError carrying the status and code', async () => {
    const api = new EditorApi(
      '/api/copy-ink',
      fakeFetch({ status: 409, body: { error: 'Branch moved.', code: 'STALE_BASE' } }),
    )

    await expect(api.publish({ changes: [], baseSha: 'old' })).rejects.toThrow(ApiError)

    try {
      await api.publish({ changes: [], baseSha: 'old' })
    } catch (error) {
      expect(error).toMatchObject({ status: 409, code: 'STALE_BASE', message: 'Branch moved.' })
    }
  })

  it('handles an empty response body', async () => {
    const api = new EditorApi('/api/copy-ink', fakeFetch({ status: 200 }))
    await expect(api.signOut()).resolves.toEqual({})
  })
})
