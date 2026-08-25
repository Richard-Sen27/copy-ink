import { describe, expect, it, vi } from 'vitest'
import { LocalBackend, base64ToBytes, bytesToBase64 } from '../../src/backend/local.js'
import { memoryFs } from '../../src/core/fs.js'

describe('base64 helpers', () => {
  it('round-trip', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255])
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes)
  })
})

describe('LocalBackend', () => {
  const setup = () => {
    const fs = memoryFs({ 'site/content/a.yml': 'x: 1\n', 'site/content/sub/b.yml': 'y: 2\n' })
    const onWrite = vi.fn()
    return { fs, onWrite, backend: new LocalBackend({ root: 'site', fs, onWrite }) }
  }

  it('reads a file', async () => {
    const { backend } = setup()
    expect(new TextDecoder().decode(await backend.read('content/a.yml'))).toBe('x: 1\n')
  })

  it('lists a prefix recursively', async () => {
    const { backend } = setup()
    expect(await backend.list('content')).toEqual(['content/a.yml', 'content/sub/b.yml'])
  })

  it('has no head commit to race against', async () => {
    expect(await setup().backend.headSha()).toBeNull()
  })

  it('writes text changes straight to the working tree', async () => {
    const { backend, fs, onWrite } = setup()

    const result = await backend.commit(
      [{ path: 'content/a.yml', content: 'x: 2\n', encoding: 'utf-8' }],
      null,
      'msg',
    )

    expect(result).toMatchObject({ ok: true })
    expect(fs.readFile('site/content/a.yml')).toBe('x: 2\n')
    expect(onWrite).toHaveBeenCalledOnce()
  })

  it('decodes base64 payloads', async () => {
    const { backend, fs } = setup()
    await backend.commit(
      [{ path: 'public/img.png', content: bytesToBase64(new Uint8Array([1, 2, 3])), encoding: 'base64' }],
      null,
      'msg',
    )

    expect(fs.readBytes('site/public/img.png')).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('applies deletions', async () => {
    const { backend, fs } = setup()
    await backend.commit([{ path: 'content/a.yml', delete: true }], null, 'msg')
    expect(fs.exists('site/content/a.yml')).toBe(false)
  })
})
