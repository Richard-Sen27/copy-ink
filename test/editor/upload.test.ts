import { describe, expect, it } from 'vitest'
import { safeFilename, validateRemoteUrl, validateUpload } from '../../src/editor/upload.js'

describe('safeFilename', () => {
  it.each([
    ['Photo of the Team.PNG', 'image/png', 'photo-of-the-team.png'],
    ['Ünsere Größe.jpg', 'image/jpeg', 'uensere-groesse.jpg'],
    ['no-extension', 'image/webp', 'no-extension.webp'],
    ['.hidden', 'image/png', 'hidden.png'],
  ])('%o -> %o', (name, type, expected) => {
    expect(safeFilename(name, type)).toBe(expected)
  })

  it('neutralises path traversal rather than preserving any of it', () => {
    expect(safeFilename('../../etc/passwd', 'image/png')).toBe('untitled.png')
    expect(safeFilename('a/b/c.png', 'image/png')).toBe('a-b-c.png')
  })

  it('never produces a path separator', () => {
    for (const name of ['a/b/c.png', '../x.png', 'a\\b.png']) {
      expect(safeFilename(name, 'image/png')).not.toMatch(/[\/\\]/)
    }
  })
})

describe('validateUpload', () => {
  const limits = { maxUploadBytes: 1024 }

  it('accepts a supported image within the limit', () => {
    expect(validateUpload({ name: 'a.png', size: 500, type: 'image/png' }, limits)).toBeNull()
  })

  it('rejects an unsupported type', () => {
    expect(validateUpload({ name: 'a.pdf', size: 10, type: 'application/pdf' }, limits)).toMatch(
      /not a supported image/,
    )
  })

  it('rejects an oversized file with both sizes named', () => {
    const message = validateUpload({ name: 'a.png', size: 5000, type: 'image/png' }, limits)
    expect(message).toContain('5 kB')
    expect(message).toContain('1 kB')
  })
})

describe('validateRemoteUrl', () => {
  const hosts = ['cdn.example.com']

  it('accepts an allowlisted host', () => {
    expect(validateRemoteUrl('https://cdn.example.com/a.png', hosts)).toBeNull()
  })

  it('rejects an undeclared host and names the permitted ones', () => {
    const message = validateRemoteUrl('https://evil.test/a.png', hosts)
    expect(message).toContain('evil.test')
    expect(message).toContain('cdn.example.com')
  })

  it('explains what to do when no hosts are configured', () => {
    expect(validateRemoteUrl('https://any.test/a.png', [])).toMatch(/images\.allowedHosts/)
  })

  it('rejects a relative path', () => {
    expect(validateRemoteUrl('/local.png', hosts)).toMatch(/full https:\/\/ URL/)
  })

  it('rejects an empty value', () => {
    expect(validateRemoteUrl('   ', hosts)).toBe('Enter an image URL.')
  })
})
