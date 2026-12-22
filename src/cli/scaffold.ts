/**
 * The files `copy-ink init` writes, and the edits it makes to files a project
 * already owns. Kept pure — every function takes and returns text — so the
 * command stays a thin layer over them and each edit is testable on its own.
 */

export interface ScaffoldOptions {
  readonly locale: string
  readonly repo: string | null
}

export function renderConfig(options: ScaffoldOptions): string {
  const backend = options.repo
    ? `  // Commits go to this repository. \`copy-ink doctor\` lists the credentials
  // it needs in the environment.
  backend: { type: 'github', repo: '${options.repo}' },

  // Only these GitHub logins or email addresses may edit. An empty list means
  // nobody can, which is what \`doctor\` will tell you until you fill it in.
  auth: { provider: 'github', allowlist: [] },`
    : `  // The local backend writes edits straight into this working tree and signs
  // you in without GitHub, so \`next dev\` needs no credentials at all. Swap it
  // for \`{ type: 'github', repo: 'you/site' }\` before deploying.
  backend: { type: 'local' },`

  return `import { defineConfig } from 'copy-ink/config'

// Every key has a default; this is the short version. The full list is at
// https://Richard-Sen27.github.io/copy-ink/docs/reference/configuration
export default defineConfig({
  contentDir: 'content',
  defaultLocale: '${options.locale}',
  locales: ['${options.locale}'],

${backend}
})
`
}

export function renderSetup(configSpecifier: string): string {
  return `import { setupCopyInk } from 'copy-ink/server'
import config from '${configSpecifier}'

// Must run at module scope, from a module the root layout imports — not during
// render. The route handler needs the returned runtime, so keep the export.
export default setupCopyInk(config)
`
}

export function renderMiddleware(proxy: boolean): string {
  return `export { ${proxy ? 'copyInkProxy as proxy' : 'copyInkMiddleware as middleware'} } from 'copy-ink/middleware'

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
`
}

export function renderRouteHandler(setupSpecifier: string): string {
  return `import { createCopyInkHandler } from 'copy-ink/server'
import copyInk from '${setupSpecifier}'

// The runtime is passed explicitly: a route handler is its own entry point with
// its own module graph, so the root layout's import registers nothing here.
export const { GET, POST } = createCopyInkHandler(copyInk)
export const runtime = 'nodejs'
`
}

export function renderAdminPage(): string {
  return `export { AdminPage as default } from 'copy-ink/admin'\n`
}

export function renderIndexContent(): string {
  return `# Content for the site root, read as <Copy field="heroTitle" scope="" />.
# Folders under content/ mirror your App Router segments from here.
heroTitle: "Hello!"
`
}

export type LayoutWiring =
  | { readonly status: 'wired'; readonly source: string }
  | { readonly status: 'already' }
  | { readonly status: 'unrecognised' }

const IMPORT_STATEMENT = /^import\s+(?:[\s\S]*?\bfrom\s+)?['"][^'"]+['"];?/gm

/**
 * Adds the setup import and `<CopyInkScripts />` to a root layout.
 *
 * Deliberately conservative: it needs a `</body>` to anchor to and gives up
 * rather than guessing, because this is the one file `init` touches that the
 * project author wrote themselves.
 */
export function wireRootLayout(source: string, setupSpecifier: string): LayoutWiring {
  if (source.includes('CopyInkScripts')) return { status: 'already' }

  const close = source.lastIndexOf('</body>')
  if (close === -1) return { status: 'unrecognised' }

  // Indent to match the closing tag, and give the component its own line even
  // when the whole body was written inline.
  const lineStart = source.lastIndexOf('\n', close) + 1
  const indent = /^[ \t]*/.exec(source.slice(lineStart))?.[0] ?? ''
  const lead = source.slice(lineStart, close).trim() === '' ? '' : `\n${indent}`

  const withScripts = `${source.slice(0, close)}${lead}  <CopyInkScripts />\n${indent}${source.slice(close)}`

  const statements = [`import { CopyInkScripts } from 'copy-ink/server'`]
  if (!source.includes(setupSpecifier)) statements.push(`import '${setupSpecifier}'`)

  // Matching whole statements rather than lines keeps a multi-line import from
  // being cut in half.
  const last = [...withScripts.matchAll(IMPORT_STATEMENT)].at(-1)

  if (last) {
    const after = last.index + last[0].length
    return {
      status: 'wired',
      source: `${withScripts.slice(0, after)}\n${statements.join('\n')}${withScripts.slice(after)}`,
    }
  }

  // No imports to follow, so go to the top — but never above a directive.
  const directive = /^\s*(['"])use [a-z]+\1;?[^\n]*\n/.exec(withScripts)?.[0] ?? ''

  return {
    status: 'wired',
    source: `${directive}${statements.join('\n')}\n\n${withScripts.slice(directive.length)}`,
  }
}

/**
 * What `include` has to say. A bare `".copy-ink"` looks right and matches
 * nothing: TypeScript expands a directory to a glob that skips dot-folders.
 */
export const TSCONFIG_INCLUDE = '.copy-ink/*.d.ts'

const BARE_INCLUDE = /"(?:\.\/)?\.copy-ink\/?"/

/** The `include` array's text, or null when tsconfig has none. */
function includeBody(source: string): { readonly at: number; readonly text: string } | null {
  const match = /"include"\s*:\s*\[/.exec(source)
  if (!match) return null

  const at = match.index + match[0].length
  const end = source.indexOf(']', at)
  return { at, text: source.slice(at, end === -1 ? source.length : end) }
}

/** How tsconfig treats the generated types. `bare` is listed but never loaded. */
export function tsconfigStatus(source: string): 'included' | 'bare' | 'missing' {
  const text = includeBody(source)?.text ?? ''
  const rest = text.replace(BARE_INCLUDE, '')
  if (rest.includes('.copy-ink')) return 'included'
  return rest === text ? 'missing' : 'bare'
}

/**
 * Adds the generated types to tsconfig's `include`, in place, so a hand-written
 * comment or key order survives — which rewriting the JSON would not manage.
 */
export function addTsconfigInclude(source: string): string | null {
  const body = includeBody(source)
  const status = tsconfigStatus(source)
  if (!body || status === 'included') return null

  const { at, text } = body
  if (status === 'bare') {
    return `${source.slice(0, at)}${text.replace(BARE_INCLUDE, `"${TSCONFIG_INCLUDE}"`)}${source.slice(at + text.length)}`
  }

  const spacing = /^[ \t\r\n]*/.exec(text)?.[0] ?? ''
  const insertion =
    text.trim() === ''
      ? `${spacing.includes('\n') ? spacing : ''}"${TSCONFIG_INCLUDE}"`
      : spacing.includes('\n')
        ? `${spacing}"${TSCONFIG_INCLUDE}",`
        : `"${TSCONFIG_INCLUDE}", `

  return `${source.slice(0, at)}${insertion}${source.slice(at)}`
}

/**
 * Wires `copy-ink types` into `dev` and `build`. The generated field types are
 * derived from JSX, so a build that skips them typechecks against stale unions.
 */
export function addTypesScripts(source: string): string | null {
  const pkg = JSON.parse(source) as { scripts?: Record<string, string> }
  const scripts = pkg.scripts
  if (!scripts) return null

  const added: string[] = []
  for (const stage of ['dev', 'build'] as const) {
    const hook = `pre${stage}`
    if (scripts[stage] && !scripts[hook]) {
      scripts[hook] = 'copy-ink types'
      added.push(hook)
    }
  }

  if (added.length === 0) return null

  const indent = /\n([ \t]+)"/.exec(source)?.[1] ?? '  '
  return `${JSON.stringify(pkg, null, indent)}\n`
}

export function addGitignoreEntry(source: string): string | null {
  if (/^\.copy-ink\/?$/m.test(source)) return null
  const separator = source === '' || source.endsWith('\n') ? '' : '\n'
  return `${source}${separator}.copy-ink/\n`
}
