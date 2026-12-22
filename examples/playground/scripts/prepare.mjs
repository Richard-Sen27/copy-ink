#!/usr/bin/env node
/**
 * Gets the folder ready to run. The site reads and writes `content/` and
 * `public/content/`, which git ignores; `seed/` holds what they start as.
 *
 * `--reset` throws the working copies away first.
 */
import { cpSync, existsSync, lstatSync, mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const site = dirname(dirname(fileURLToPath(import.meta.url)))
export const root = join(site, '../..')

const FOLDERS = ['content', 'public/content']

export function seed({ reset = false } = {}) {
  let copied = false

  for (const folder of FOLDERS) {
    const target = join(site, folder)
    if (reset) rmSync(target, { recursive: true, force: true })
    if (existsSync(target)) continue

    cpSync(join(site, 'seed', folder), target, { recursive: true })
    copied = true
  }

  return copied
}

/**
 * `copy-ink` is the repository this folder sits in. Next and React are found
 * further up, in its node_modules, so there is exactly one copy of each.
 */
export function link() {
  const target = join(site, 'node_modules/copy-ink')
  mkdirSync(dirname(target), { recursive: true })
  if (!lstatSync(target, { throwIfNoEntry: false })) symlinkSync(root, target, 'junction')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const reset = process.argv.includes('--reset')
  link()
  const copied = seed({ reset })
  if (reset) console.log('playground: every text and picture is back to how it started.')
  else console.log(copied ? 'playground: copied the starting content.' : 'playground: kept your content.')
}
