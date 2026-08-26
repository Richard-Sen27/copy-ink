import { describe, expect, it } from 'vitest'
import { detectAppDir, routePatternForFile, routeScopeForFile } from '../../src/manifest/routes.js'

const scope = (file: string) => routeScopeForFile(file, { appDir: 'app' })

describe('routeScopeForFile', () => {
  it.each([
    ['app/page.tsx', ''],
    ['app/about/page.tsx', 'about'],
    ['app/about/team/page.tsx', 'about/team'],
    ['app/(marketing)/about/page.tsx', 'about'],
    ['app/(marketing)/(inner)/about/page.tsx', 'about'],
    ['app/@modal/about/page.tsx', 'about'],
    ['app/[locale]/about/page.tsx', 'about'],
    ['app/[lang]/page.tsx', ''],
    ['app/page.jsx', ''],
  ])('%s -> %o', (file, expected) => {
    expect(scope(file)).toBe(expected)
  })

  it.each([
    'app/layout.tsx',
    'app/about/layout.tsx',
    'app/template.tsx',
    'app/api/x/route.ts',
    'components/Hero.tsx',
    'app/about/Hero.tsx',
  ])('has no static scope for %s', (file) => {
    expect(scope(file)).toBeNull()
  })

  it('has no static scope for a dynamic route', () => {
    expect(scope('app/blog/[slug]/page.tsx')).toBeNull()
    expect(scope('app/shop/[...rest]/page.tsx')).toBeNull()
  })

  it('honours a src/app layout', () => {
    expect(routeScopeForFile('src/app/about/page.tsx', { appDir: 'src/app' })).toBe('about')
    expect(routeScopeForFile('src/app/about/page.tsx', { appDir: 'app' })).toBeNull()
  })
})

describe('routePatternForFile', () => {
  const pattern = (file: string) => routePatternForFile(file, { appDir: 'app' })

  it.each([
    ['app/page.tsx', '/'],
    ['app/about/page.tsx', '/about'],
    ['app/blog/[slug]/page.tsx', '/blog/[slug]'],
    ['app/(marketing)/blog/[slug]/page.tsx', '/blog/[slug]'],
    ['app/[locale]/blog/[slug]/page.tsx', '/blog/[slug]'],
    ['app/shop/[...rest]/page.tsx', '/shop/[...rest]'],
  ])('%s -> %o', (file, expected) => {
    expect(pattern(file)).toBe(expected)
  })

  it('keeps the dynamic segment routeScopeForFile refuses', () => {
    expect(pattern('app/blog/[slug]/page.tsx')).toBe('/blog/[slug]')
    expect(routeScopeForFile('app/blog/[slug]/page.tsx', { appDir: 'app' })).toBeNull()
  })

  it('is null for anything that is not a page file', () => {
    expect(pattern('app/blog/layout.tsx')).toBeNull()
    expect(pattern('lib/helper.ts')).toBeNull()
  })
})

describe('detectAppDir', () => {
  it('prefers app over src/app', () => {
    expect(detectAppDir('root', { exists: (p) => p === 'root/app' })).toBe('app')
    expect(detectAppDir('root', { exists: (p) => p === 'root/src/app' })).toBe('src/app')
    expect(detectAppDir('root', { exists: () => false })).toBeNull()
  })
})
