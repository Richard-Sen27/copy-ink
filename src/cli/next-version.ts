import type { ContentFs } from '../core/fs.js'

/** The release that renamed `middleware.ts` to `proxy.ts`. */
export const PROXY_SINCE = 16

function majorOf(version: unknown): number | null {
  const match = typeof version === 'string' ? /(\d+)(?:\.|$|\s|-)/.exec(version) : null
  return match ? Number(match[1]) : null
}

function readJson(path: string, fs: ContentFs): Record<string, unknown> | null {
  try {
    return fs.exists(path) ? (JSON.parse(fs.readFile(path)) as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/**
 * Major version of Next this project builds with, or null when nothing says.
 *
 * The installed copy is the truth and may sit further up, in a workspace root;
 * the range in package.json is the next best thing before an install.
 */
export function nextMajor(root: string, fs: ContentFs): number | null {
  const parts = root.split('/')

  for (let depth = parts.length; depth > 0; depth -= 1) {
    const dir = parts.slice(0, depth).join('/')
    const installed = majorOf(readJson(`${dir}${dir === '' && root === '' ? '' : '/'}node_modules/next/package.json`, fs)?.version)
    if (installed !== null) return installed
  }

  const pkg = readJson(root === '' ? 'package.json' : `${root}/package.json`, fs)
  const ranges = [pkg?.dependencies, pkg?.devDependencies] as Array<Record<string, unknown> | undefined>
  return ranges.map((range) => majorOf(range?.next)).find((major) => major !== null) ?? null
}

/** An unknown version is most likely `latest`, so it gets the current name. */
export function usesProxy(major: number | null): boolean {
  return major === null || major >= PROXY_SINCE
}
