const PAGE_FILES = new Set(['page.tsx', 'page.jsx', 'page.ts', 'page.js'])

/** Segment names commonly used for the locale in a `[locale]` route. */
const LOCALE_PARAMS = new Set(['[locale]', '[lang]', '[language]'])

function isGroup(segment: string): boolean {
  return segment.startsWith('(') && segment.endsWith(')')
}

function isSlot(segment: string): boolean {
  return segment.startsWith('@')
}

function isDynamic(segment: string): boolean {
  return segment.startsWith('[') && segment.endsWith(']')
}

export interface RouteScopeOptions {
  /** App directory, relative to the project root — `app` or `src/app`. */
  readonly appDir: string
}

/**
 * Infers the content scope a page file maps to.
 *
 * Returns null when the scope cannot be known statically — a layout (which
 * renders under many routes) or a route with a dynamic segment. Those need an
 * explicit `scope`, and `copy-ink check` says so.
 */
export function routeScopeForFile(file: string, options: RouteScopeOptions): string | null {
  const prefix = `${options.appDir.replace(/^\.\//, '').replace(/\/+$/, '')}/`
  if (!file.startsWith(prefix)) return null

  const parts = file.slice(prefix.length).split('/')
  const filename = parts.pop()
  if (!filename || !PAGE_FILES.has(filename)) return null

  const segments: string[] = []

  for (const segment of parts) {
    if (isGroup(segment) || isSlot(segment)) continue
    if (LOCALE_PARAMS.has(segment)) continue
    if (isDynamic(segment)) return null
    segments.push(segment)
  }

  return segments.join('/')
}

export interface AppDirDetection {
  exists(path: string): boolean
}

/** Finds the App Router directory, preferring `app` over `src/app`. */
export function detectAppDir(root: string, fs: AppDirDetection): string | null {
  for (const candidate of ['app', 'src/app']) {
    if (fs.exists(root === '' ? candidate : `${root}/${candidate}`)) return candidate
  }
  return null
}
