import fs from 'node:fs'
import path from 'node:path'

/**
 * The filesystem surface copy-ink needs. Injectable so path resolution,
 * the CLI and the content store are all testable without touching disk.
 */
export interface ContentFs {
  exists(p: string): boolean
  isDirectory(p: string): boolean
  readFile(p: string): string
  readBytes(p: string): Uint8Array
  readdir(p: string): string[]
  writeFile(p: string, contents: string | Uint8Array): void
  mkdirp(p: string): void
  remove(p: string): void
  rename(from: string, to: string): void
}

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

/**
 * In-memory `ContentFs` over a flat `path -> contents` map. Directories are
 * implied by the paths present.
 */
export function memoryFs(initial: Record<string, string | Uint8Array> = {}): ContentFs & {
  files: Map<string, string | Uint8Array>
} {
  const files = new Map<string, string | Uint8Array>(Object.entries(initial))

  const normalise = (p: string): string => p.replace(/\/+$/g, '') || '/'

  const dirsOf = (): Set<string> => {
    const dirs = new Set<string>()
    for (const key of files.keys()) {
      const parts = key.split('/')
      for (let i = 1; i < parts.length; i += 1) {
        dirs.add(parts.slice(0, i).join('/'))
      }
    }
    return dirs
  }

  return {
    files,
    exists: (p) => files.has(normalise(p)) || dirsOf().has(normalise(p)),
    isDirectory: (p) => dirsOf().has(normalise(p)),
    readFile: (p) => {
      const value = files.get(normalise(p))
      if (value === undefined) throw new Error(`ENOENT: ${p}`)
      return typeof value === 'string' ? value : new TextDecoder().decode(value)
    },
    readBytes: (p) => {
      const value = files.get(normalise(p))
      if (value === undefined) throw new Error(`ENOENT: ${p}`)
      return typeof value === 'string' ? new TextEncoder().encode(value) : value
    },
    readdir: (p) => {
      const prefix = `${normalise(p)}/`
      const entries = new Set<string>()
      for (const key of files.keys()) {
        if (!key.startsWith(prefix)) continue
        const rest = key.slice(prefix.length)
        const head = rest.split('/')[0]
        if (head) entries.add(head)
      }
      return [...entries].sort()
    },
    writeFile: (p, contents) => {
      files.set(normalise(p), contents)
    },
    mkdirp: () => {
      // Directories are implied by file paths.
    },
    remove: (p) => {
      const target = normalise(p)
      for (const key of [...files.keys()]) {
        if (key === target || key.startsWith(`${target}/`)) files.delete(key)
      }
    },
    rename: (from, to) => {
      const source = normalise(from)
      const destination = normalise(to)
      for (const key of [...files.keys()]) {
        if (key === source) {
          files.set(destination, files.get(key)!)
          files.delete(key)
        } else if (key.startsWith(`${source}/`)) {
          files.set(destination + key.slice(source.length), files.get(key)!)
          files.delete(key)
        }
      }
    },
  }
}
