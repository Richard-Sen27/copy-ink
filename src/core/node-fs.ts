import fs from 'node:fs'
import path from 'node:path'
import type { ContentFs } from './fs.js'

/**
 * The real filesystem. Kept in its own module so `node:fs` never enters the
 * import graph of `copy-ink`'s root entry, which client components reach
 * through `useCopy`.
 */
export const nodeFs: ContentFs = {
  exists: (p) => fs.existsSync(p),
  isDirectory: (p) => {
    try {
      return fs.statSync(p).isDirectory()
    } catch {
      return false
    }
  },
  readFile: (p) => fs.readFileSync(p, 'utf8'),
  readBytes: (p) => new Uint8Array(fs.readFileSync(p)),
  readdir: (p) => {
    try {
      return fs.readdirSync(p)
    } catch {
      return []
    }
  },
  writeFile: (p, contents) => {
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, contents)
  },
  mkdirp: (p) => {
    fs.mkdirSync(p, { recursive: true })
  },
  remove: (p) => {
    fs.rmSync(p, { recursive: true, force: true })
  },
  rename: (from, to) => {
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.renameSync(from, to)
  },
}
