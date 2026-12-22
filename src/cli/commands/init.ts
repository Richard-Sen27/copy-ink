import { issue, type Issue } from '../../core/errors.js'
import { detectAppDir } from '../../manifest/routes.js'
import { CONFIG_FILENAMES } from '../context.js'
import { nextMajor, usesProxy } from '../next-version.js'
import {
  addGitignoreEntry,
  addTsconfigInclude,
  addTypesScripts,
  renderAdminPage,
  renderConfig,
  renderIndexContent,
  renderMiddleware,
  renderRouteHandler,
  renderSetup,
  TSCONFIG_INCLUDE,
  tsconfigStatus,
  wireRootLayout,
} from '../scaffold.js'
import type { CommandResult, ProjectContext, StandaloneCommand } from './shared.js'
import { exitCodeFor, MIDDLEWARE_FILES, PROXY_FILES } from './shared.js'

const LAYOUT_FILES = ['layout.tsx', 'layout.jsx', 'layout.js']
const REPO_SLUG = /^[\w.-]+\/[\w.-]+$/

function stop(problem: Issue): CommandResult {
  return { issues: [problem], lines: [], exitCode: 1 }
}

/** `app` -> `../`, `src/app` -> `../../`. */
function upTo(dir: string): string {
  return '../'.repeat(dir.split('/').length)
}

/** `contentDir` as written in a config this cannot import yet. */
function configuredContentDir(source: string): string {
  const value = /\bcontentDir\s*:\s*['"`]([^'"`$]+)['"`]/.exec(source)?.[1] ?? 'content'
  return value.replace(/^\.?\/+|\/+$/g, '') || 'content'
}

/**
 * Wires copy-ink into an existing App Router project: the config, the setup
 * module, the middleware, the route handler, the sign-in page and a first
 * content file, plus the edits to `layout`, `tsconfig` and `package.json` that
 * a project is otherwise left to make by hand.
 *
 * Nothing is overwritten without `--force`, and `--dry-run` prints the plan.
 */
export const init: StandaloneCommand = async (ctx, args): Promise<CommandResult> => {
  const dryRun = args.flags.has('dry-run')
  const force = args.flags.has('force')
  const locale = args.options.get('locale') ?? 'en'
  const repo = args.options.get('repo') ?? null

  const wrote = dryRun ? 'Would write' : 'Wrote'
  const updated = dryRun ? 'Would update' : 'Updated'

  const issues: Issue[] = []
  const lines: string[] = []

  const at = (relative: string): string => (ctx.root === '' ? relative : `${ctx.root}/${relative}`)
  const exists = (relative: string): boolean => ctx.fs.exists(at(relative))
  const read = (relative: string): string => ctx.fs.readFile(at(relative))
  const firstExisting = (candidates: readonly string[]): string | null =>
    candidates.find(exists) ?? null

  const write = (relative: string, contents: string): void => {
    if (!dryRun) ctx.fs.writeFile(at(relative), contents)
  }

  const create = (relative: string, contents: string): void => {
    if (exists(relative) && !force) {
      lines.push(`Kept ${relative} — already there`)
      return
    }
    write(relative, contents)
    lines.push(`${wrote} ${relative}`)
  }

  const rewrite = (relative: string, next: string | null, note: string): void => {
    if (next === null) return
    write(relative, next)
    lines.push(`${updated} ${relative} — ${note}`)
  }

  if (repo !== null && !REPO_SLUG.test(repo)) {
    return stop(
      issue('error', 'backend-repo', `--repo="${repo}" is not in "owner/repo" form.`, {
        hint: 'Omit --repo to start on the local backend and switch later.',
      }),
    )
  }

  if (!exists('package.json')) {
    return stop(
      issue('error', 'no-package-json', `No package.json in ${ctx.root === '' ? '.' : ctx.root}.`, {
        hint: 'Run this from the root of a Next.js project — `npx create-next-app@latest` first if there is not one yet.',
      }),
    )
  }

  const appDir = detectAppDir(ctx.root, { exists: (path) => ctx.fs.isDirectory(path) })

  if (!appDir) {
    return stop(
      issue('error', 'no-app-dir', 'No app/ or src/app/ directory found.', {
        hint: 'copy-ink needs the App Router. The Pages Router is not supported and will not be.',
      }),
    )
  }

  const packageSource = read('package.json')
  let dependencies: Record<string, string> = {}
  let packageReadable = true

  try {
    const parsed = JSON.parse(packageSource) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }
    dependencies = { ...parsed.devDependencies, ...parsed.dependencies }
  } catch {
    packageReadable = false
    issues.push(
      issue('warning', 'package-unreadable', 'package.json could not be parsed.', {
        file: 'package.json',
        hint: 'Its scripts were left alone.',
      }),
    )
  }

  if (packageReadable && !dependencies['copy-ink']) {
    issues.push(
      issue('warning', 'not-installed', 'copy-ink is not a dependency of this project.', {
        file: 'package.json',
        hint: 'Run: npm install copy-ink',
      }),
    )
  }

  if (packageReadable && !dependencies.next) {
    issues.push(
      issue('warning', 'next-missing', 'next is not a dependency of this project.', {
        file: 'package.json',
        hint: 'copy-ink targets Next.js 15 or later, App Router.',
      }),
    )
  }

  // TypeScript is the common case; a JS project gets the same files with the
  // extensions its bundler resolves, and an `.mjs` config the CLI can import.
  const typescript = exists('tsconfig.json')
  const script = typescript ? 'ts' : 'js'
  const component = typescript ? 'tsx' : 'jsx'
  const setupFile = `copy-ink.setup.${script}`
  const routeDir = `${appDir}/api/copy-ink/[...copyInk]`

  lines.push(`Next.js App Router in ${appDir}/ (${typescript ? 'TypeScript' : 'JavaScript'})`)

  const existingConfig = firstExisting(CONFIG_FILENAMES)
  if (existingConfig && !force) {
    lines.push(`Kept ${existingConfig} — already there`)
  } else {
    create(typescript ? 'copy-ink.config.ts' : 'copy-ink.config.mjs', renderConfig({ locale, repo }))
  }

  create(setupFile, renderSetup(typescript ? './copy-ink.config' : './copy-ink.config.mjs'))

  // Either name counts as existing: Next refuses to build a project with both.
  const proxy = usesProxy(nextMajor(ctx.root, ctx.fs))
  const existingMiddleware = firstExisting([...PROXY_FILES, ...MIDDLEWARE_FILES])

  if (!existingMiddleware) {
    create(
      `${appDir === 'src/app' ? 'src/' : ''}${proxy ? 'proxy' : 'middleware'}.${script}`,
      renderMiddleware(proxy),
    )
  } else if (read(existingMiddleware).includes('copy-ink')) {
    lines.push(`Kept ${existingMiddleware} — already uses copy-ink's middleware`)
  } else {
    issues.push(
      issue('warning', 'middleware-not-wired', `${existingMiddleware} was left alone.`, {
        file: existingMiddleware,
        hint: "copy-ink resolves the current route from a header its middleware sets. Compose yours with createCopyInkMiddleware({ before }), or createCopyInkProxy in a proxy file.",
      }),
    )
  }

  create(`${routeDir}/route.${script}`, renderRouteHandler(`${upTo(routeDir)}copy-ink.setup`))
  create(`${appDir}/admin/page.${component}`, renderAdminPage())

  // The one file here that becomes the client's. Any content at all means the
  // project has its own idea of what goes where, and a sample would at best be
  // noise and at worst a second file for the same page — `--force` or not.
  const contentDir = existingConfig ? configuredContentDir(read(existingConfig)) : 'content'
  if (ctx.fs.readdir(at(contentDir)).length > 0) lines.push(`Kept ${contentDir}/ — already has content`)
  else create(`${contentDir}/_index.yml`, renderIndexContent())

  const layout = firstExisting(LAYOUT_FILES.map((file) => `${appDir}/${file}`))
  const layoutSetup = `${upTo(appDir)}copy-ink.setup`

  if (!layout) {
    issues.push(
      issue('warning', 'layout-missing', `No root layout in ${appDir}/.`, {
        hint: `Render <CopyInkScripts /> inside <body>, and import '${layoutSetup}' at the top.`,
      }),
    )
  } else {
    const wiring = wireRootLayout(read(layout), layoutSetup)

    if (wiring.status === 'wired') {
      write(layout, wiring.source)
      lines.push(`${updated} ${layout} — renders <CopyInkScripts />`)
    } else if (wiring.status === 'already') {
      lines.push(`Kept ${layout} — already renders <CopyInkScripts />`)
    } else {
      issues.push(
        issue('warning', 'layout-not-wired', `No </body> found in ${layout}, so it was left alone.`, {
          file: layout,
          hint: `Render <CopyInkScripts /> inside <body>, and import '${layoutSetup}' at the top.`,
        }),
      )
    }
  }

  if (typescript) {
    const tsconfig = read('tsconfig.json')
    const next = addTsconfigInclude(tsconfig)

    if (next) rewrite('tsconfig.json', next, `includes ${TSCONFIG_INCLUDE}`)
    else if (tsconfigStatus(tsconfig) !== 'included') {
      issues.push(
        issue('warning', 'tsconfig-include', 'tsconfig.json has no "include" to add the generated types to.', {
          file: 'tsconfig.json',
          hint: `Add "${TSCONFIG_INCLUDE}" to "include" so they are picked up.`,
        }),
      )
    }
  }

  if (packageReadable) {
    rewrite('package.json', addTypesScripts(packageSource), 'runs copy-ink types before dev and build')
  }

  if (exists('.gitignore')) {
    rewrite('.gitignore', addGitignoreEntry(read('.gitignore')), 'ignores .copy-ink/')
  }

  lines.push('')
  lines.push('Next steps:')
  lines.push('  npx copy-ink types    generate the manifest and field types')
  if (repo) lines.push('  Set the GitHub credentials and COPY_INK_SESSION_SECRET — copy-ink doctor lists them')
  lines.push('  npm run dev           then open /admin and sign in')
  lines.push('  npx copy-ink doctor   before you deploy')

  return { issues, lines, exitCode: exitCodeFor(issues) }
}
