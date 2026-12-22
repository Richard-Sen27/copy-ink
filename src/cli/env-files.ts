import type { ContentFs } from '../core/fs.js'

/** The files Next reads its environment from, strongest first. */
const ENV_FILES = [
  '.env.production.local',
  '.env.development.local',
  '.env.local',
  '.env.production',
  '.env.development',
  '.env',
]

const ASSIGNMENT =
  /^[ \t]*(?:export[ \t]+)?([\w.-]+)[ \t]*=[ \t]*("(?:\\.|[^"\\])*"|'[^']*'|`[^`]*`|[^\r\n]*)/gm

/** Reads `KEY=value` lines, quoted multi-line values — a private key — included. */
export function parseEnv(source: string): Record<string, string> {
  const out: Record<string, string> = {}

  for (const [, name, raw] of source.matchAll(ASSIGNMENT)) {
    const quoted = /^(["'`])([\s\S]*)\1$/.exec(raw!)
    out[name!] = quoted ? quoted[2]! : raw!.replace(/(?:^|\s)#.*$/, '').trim()
  }

  return out
}

export interface ProjectEnv {
  readonly values: Readonly<Record<string, string | undefined>>
  /** Env files that supplied a `COPY_INK_*` value the process itself lacks. */
  readonly files: readonly string[]
}

/**
 * The environment the site will run with here: Next loads these files itself,
 * so a check that only looked at `process.env` would call a working setup
 * broken.
 */
export function readProjectEnv(
  root: string,
  fs: ContentFs,
  base: Readonly<Record<string, string | undefined>> = process.env,
): ProjectEnv {
  const values: Record<string, string | undefined> = { ...base }
  const files: string[] = []

  for (const file of ENV_FILES) {
    const path = root === '' ? file : `${root}/${file}`
    if (!fs.exists(path)) continue

    for (const [name, value] of Object.entries(parseEnv(fs.readFile(path)))) {
      if (values[name] !== undefined) continue
      values[name] = value
      if (name.startsWith('COPY_INK_') && !files.includes(file)) files.push(file)
    }
  }

  return { values, files }
}
