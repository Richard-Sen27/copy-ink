import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, normalize, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = fileURLToPath(new URL('../../src/', import.meta.url))

/**
 * Static import specifiers only. `import type` is erased by the compiler, and
 * `import(...)` is what keeps the editor in its own chunk — neither belongs in
 * the runtime graph.
 */
function staticImports(source: string): string[] {
  const out: string[] = []
  const pattern = /^\s*(?:import|export)\s+(?!type\s)(?:[^'"()]*?\sfrom\s+)?['"]([^'"]+)['"]/gm

  for (const match of source.matchAll(pattern)) out.push(match[1]!)
  return out
}

function resolveSpecifier(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null

  const base = resolve(dirname(fromFile), specifier).replace(/\.js$/, '')

  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) {
    if (existsSync(candidate)) return normalize(candidate)
  }

  return null
}

interface Graph {
  files: Set<string>
  externals: Set<string>
  relativeSpecifiers: Array<{ file: string; specifier: string }>
}

function walk(entry: string): Graph {
  const files = new Set<string>()
  const externals = new Set<string>()
  const relativeSpecifiers: Array<{ file: string; specifier: string }> = []
  const queue = [normalize(resolve(SRC, entry))]

  while (queue.length > 0) {
    const file = queue.pop()!
    if (files.has(file)) continue
    files.add(file)

    for (const specifier of staticImports(readFileSync(file, 'utf8'))) {
      if (!specifier.startsWith('.')) {
        externals.add(specifier)
        continue
      }

      relativeSpecifiers.push({ file: relative(SRC, file), specifier })
      const resolved = resolveSpecifier(file, specifier)
      if (resolved) queue.push(resolved)
    }
  }

  return { files, externals, relativeSpecifiers }
}

const inEditor = (files: Set<string>): string[] =>
  [...files].map((file) => relative(SRC, file)).filter((file) => /^(editor|studio|ui)\//.test(file))

describe('visitor bundle isolation', () => {
  const root = walk('index.ts')

  it('never statically imports the editor from the root entry', () => {
    // A leaked static import would pull the editor into every visitor's bundle
    // and silently undermine the core promise, so this is asserted in CI.
    expect(inEditor(root.files)).toEqual([])
  })

  it('keeps the editor behind a dynamic import in the loader', () => {
    const loader = readFileSync(join(SRC, 'components/editor-loader.tsx'), 'utf8')

    expect(loader).toContain("import('../editor/index.js')")
    expect(staticImports(loader)).not.toContain('../editor/index.js')
  })

  it('keeps the studio behind a dynamic import in its loader', () => {
    const loader = readFileSync(join(SRC, 'components/studio-loader.tsx'), 'utf8')

    expect(loader).toContain("import('../studio/index.js')")
    expect(inEditor(walk('components/studio-loader.tsx').files)).toEqual([])
  })

  it('pulls in no Node built-ins, so it stays usable in a client component', () => {
    expect([...root.externals].filter((name) => name.startsWith('node:'))).toEqual([])
  })

  it('depends on nothing beyond react, next/image and the declared runtime deps', () => {
    expect([...root.externals].sort()).toEqual(['marked', 'next/image', 'react', 'yaml'])
  })
})

describe('server entry', () => {
  const server = walk('server/index.ts')

  it('does not statically import the editor either', () => {
    expect(inEditor(server.files)).toEqual([])
  })

  it('reaches the filesystem only through the node-fs module', () => {
    // node:crypto is behind a dynamic import so the module graph stays loadable
    // outside Node, e.g. in an edge runtime that never mints an App token.
    expect([...server.externals].filter((name) => name.startsWith('node:')).sort()).toEqual([
      'node:fs',
      'node:path',
    ])
  })
})

describe('admin entry', () => {
  it('reaches the studio only through its loader', () => {
    expect(inEditor(walk('server/admin.tsx').files)).toEqual([])
  })
})

describe('middleware entry', () => {
  const middleware = walk('middleware.ts')

  it('stays loadable on the Edge runtime', () => {
    // It used to take PATH_HEADER from server/runtime.js, which dragged the
    // content store and `process.cwd()` into a bundle that has neither, and
    // failed the host's build rather than copy-ink's.
    expect([...middleware.externals].sort()).toEqual(['next/server'])
    expect([...middleware.files].map((file) => relative(SRC, file)).sort()).toEqual([
      'core/headers.ts',
      'middleware.ts',
    ])
  })
})

describe('client entry', () => {
  const client = walk('client.ts')

  it('carries nothing but React, so a client component pays no server weight', () => {
    expect([...client.externals].sort()).toEqual(['react'])
  })

  it('reaches no Node built-in and no editor module', () => {
    expect([...client.externals].filter((name) => name.startsWith('node:'))).toEqual([])
    expect(inEditor(client.files)).toEqual([])
  })
})

describe('rich entry', () => {
  it('is the Markdown renderer and nothing else, so it can go anywhere', () => {
    const rich = walk('rich/index.ts')
    expect([...rich.externals].sort()).toEqual(['marked', 'react'])
    expect(inEditor(rich.files)).toEqual([])
  })
})

describe('public surface', () => {
  it('exports what the docs and types promise', async () => {
    const root = await import('../../src/index.js')
    const middleware = await import('../../src/middleware.js')
    const rich = await import('../../src/rich/index.js')
    const { exports } = JSON.parse(readFileSync(join(SRC, '../package.json'), 'utf8'))

    expect(root.isImageNode({ _type: 'image', src: 'a.png' })).toBe(true)
    expect(root.isRemoteSrc('https://a.test/b.png') && root.isAllowedHost('a.test', ['a.test'])).toBe(true)
    expect(middleware.copyInkProxy).toBe(middleware.copyInkMiddleware)
    expect(Object.keys(rich).sort()).toEqual(['markdownToPlainText', 'renderMarkdown'])
    expect(exports['./rich'].default).toBe('./dist/rich/index.js')
  })
})

describe('cli entry', () => {
  const cli = walk('cli/bin.ts')

  it('never reaches next/*, so it runs in plain Node', () => {
    expect([...cli.externals].filter((name) => name.startsWith('next'))).toEqual([])
  })

  it('never reaches react', () => {
    expect([...cli.externals].filter((name) => name === 'react')).toEqual([])
  })
})

describe('module resolution discipline', () => {
  it('gives every relative import a .js extension so the ESM output is valid', () => {
    const offenders = [
      ...walk('index.ts').relativeSpecifiers,
      ...walk('server/index.ts').relativeSpecifiers,
      ...walk('cli/bin.ts').relativeSpecifiers,
      ...walk('editor/index.ts').relativeSpecifiers,
      ...walk('studio/index.ts').relativeSpecifiers,
      ...walk('middleware.ts').relativeSpecifiers,
      ...walk('client.ts').relativeSpecifiers,
    ].filter(({ specifier }) => !specifier.endsWith('.js'))

    expect(offenders).toEqual([])
  })
})
