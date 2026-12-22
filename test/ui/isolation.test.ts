import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const SRC = fileURLToPath(new URL('../../src/', import.meta.url))
const IMPORT = /^\s*(?:import|export)\s+(?!type\s)(?:[^'"()]*?\sfrom\s+)?['"]([^'"]+)['"]/gm

function reach(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen
  seen.add(entry)
  for (const [, specifier] of readFileSync(entry, 'utf8').matchAll(IMPORT)) {
    if (!specifier!.startsWith('.')) {
      seen.add(specifier!)
      continue
    }
    const base = resolve(dirname(entry), specifier!).replace(/\.js$/, '')
    const file = [`${base}.ts`, `${base}.tsx`].find(existsSync)
    if (file) reach(file, seen)
  }
  return seen
}

it('is never reachable from what a visitor or the server loads', () => {
  for (const entry of ['index.ts', 'client.ts', 'server/index.ts', 'middleware.ts']) {
    const files = [...reach(resolve(SRC, entry))]
    expect(files.filter((file) => file.startsWith(resolve(SRC, 'ui')))).toEqual([])
  }
})

it('needs nothing at runtime that the package does not already have', () => {
  const files = [...reach(resolve(SRC, 'ui/index.ts'))]
  const externals = files.filter((file) => !file.startsWith('/')).sort()
  expect(externals).toEqual(['marked', 'react', 'react-dom', 'react-dom/client'])
  expect(readdirSync(resolve(SRC, 'ui')).length).toBeGreaterThan(0)
})
