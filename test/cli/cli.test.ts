import { describe, expect, it, vi } from 'vitest'
import { resolveConfig } from '../../src/config/resolve.js'
import { ContentStore } from '../../src/content/store.js'
import { issue } from '../../src/core/errors.js'
import { memoryFs, type ContentFs } from '../../src/core/fs.js'
import { check } from '../../src/cli/commands/check.js'
import { doctor } from '../../src/cli/commands/doctor.js'
import { i18n } from '../../src/cli/commands/i18n.js'
import { init } from '../../src/cli/commands/init.js'
import { migrate, planLocaleFolders } from '../../src/cli/commands/migrate.js'
import { findOrphans, prune } from '../../src/cli/commands/prune.js'
import { types } from '../../src/cli/commands/types.js'
import type { ProjectContext } from '../../src/cli/commands/shared.js'
import type { CliContext } from '../../src/cli/context.js'
import { findConfigFile } from '../../src/cli/context.js'
import { helpText, parseArgs, run } from '../../src/cli/index.js'
import { parseEnv, readProjectEnv } from '../../src/cli/env-files.js'
import { formatIssues, summarise, useColour } from '../../src/cli/report.js'
import {
  addGitignoreEntry,
  addTsconfigInclude,
  addTypesScripts,
  tsconfigStatus,
  wireRootLayout,
} from '../../src/cli/scaffold.js'
import { baseConfig, defaultFiles } from '../helpers/runtime.js'

const config = resolveConfig(baseConfig).config
const ESC = String.fromCharCode(27)

const APP_FILES: Record<string, string> = {
  'site/app/page.tsx':
    "import { Copy } from 'copy-ink'\nexport default () => <h1><Copy field=\"heroTitle\" /></h1>\n",
  'site/app/about/page.tsx':
    "import { Copy } from 'copy-ink'\nexport default () => <><Copy field=\"heroTitle\" /><Copy.Image field=\"aboutImg\" /></>\n",
}

function makeContext(extra: Record<string, string> = {}): CliContext & { fs: ContentFs } {
  const fs = memoryFs({ ...defaultFiles, ...APP_FILES, ...extra })

  return {
    root: 'site',
    configPath: 'site/copy-ink.config.ts',
    config,
    warnings: [],
    fs,
    store: new ContentStore({ root: 'site', config, fs, cache: false }),
  }
}

const noArgs = { flags: new Set<string>(), options: new Map<string, string>(), positional: [] }
const withFlags = (...flags: string[]) => ({ ...noArgs, flags: new Set(flags) })
const withOptions = (options: Record<string, string>) => ({
  ...noArgs,
  options: new Map(Object.entries(options)),
})

const LAYOUT = `import './globals.css'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  )
}
`

const PACKAGE_JSON = `{
  "name": "site",
  "scripts": { "dev": "next dev", "build": "next build" },
  "dependencies": { "copy-ink": "^0.1.0", "next": "^16.3.3" }
}
`

function makeProject(extra: Record<string, string> = {}): ProjectContext & { fs: ContentFs } {
  const fs = memoryFs({
    'site/package.json': PACKAGE_JSON,
    'site/tsconfig.json': '{\n  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx"]\n}\n',
    'site/app/layout.tsx': LAYOUT,
    ...extra,
  })

  return { root: 'site', fs }
}

describe('parseArgs', () => {
  it('reads a command, flags and options', () => {
    const { command, args } = parseArgs(['check', '--no-dead-keys', '--root=/tmp/site'])

    expect(command).toBe('check')
    expect(args.flags.has('no-dead-keys')).toBe(true)
    expect(args.options.get('root')).toBe('/tmp/site')
  })

  it('collects positional arguments after the command', () => {
    expect(parseArgs(['prune', 'a', 'b']).args.positional).toEqual(['a', 'b'])
  })

  it('handles an option value containing an equals sign', () => {
    expect(parseArgs(['x', '--config=a=b']).args.options.get('config')).toBe('a=b')
  })

  it('returns a null command for an empty argv', () => {
    expect(parseArgs([]).command).toBeNull()
  })
})

describe('report formatting', () => {
  const issues = [
    issue('error', 'a', 'Something broke.', { file: 'content/a.yml', line: 3, column: 5, hint: 'Fix it.' }),
    issue('warning', 'b', 'Something is odd.'),
  ]

  it('renders location and hint', () => {
    const output = formatIssues(issues)

    expect(output).toContain('error  Something broke.')
    expect(output).toContain('content/a.yml:3:5')
    expect(output).toContain('Fix it.')
    expect(output).toContain('warning  Something is odd.')
  })

  it('emits colour only when asked', () => {
    expect(formatIssues(issues)).not.toContain(ESC)
    expect(formatIssues(issues, { colour: true })).toContain(ESC)
  })

  it('summarises counts', () => {
    expect(summarise(issues)).toBe('1 error, 1 warning')
    expect(summarise([])).toBe('No problems found.')
    expect(summarise([issues[1]!])).toBe('1 warning')
  })

  it('respects NO_COLOR and FORCE_COLOR', () => {
    expect(useColour({ NO_COLOR: '1' })).toBe(false)
    expect(useColour({ FORCE_COLOR: '1' })).toBe(true)
  })
})

describe('findConfigFile', () => {
  it('prefers the .ts form and falls back through the list', () => {
    expect(findConfigFile('site', memoryFs({ 'site/copy-ink.config.ts': '' }))).toBe(
      'site/copy-ink.config.ts',
    )
    expect(findConfigFile('site', memoryFs({ 'site/copy-ink.config.mjs': '' }))).toBe(
      'site/copy-ink.config.mjs',
    )
    expect(findConfigFile('site', memoryFs())).toBeNull()
  })
})

describe('check', () => {
  it('passes on a consistent project', async () => {
    const result = await check(makeContext(), withFlags('no-dead-keys'))

    expect(result.issues.filter((entry) => entry.severity === 'error')).toEqual([])
    expect(result.exitCode).toBe(0)
    expect(result.lines[0]).toMatch(/copy-ink usages/)
  })

  it('exits non-zero for a field that exists in code but no locale', async () => {
    const ctx = makeContext({
      'site/app/page.tsx':
        "import { Copy } from 'copy-ink'\nexport default () => <Copy field=\"ghostField\" />\n",
    })

    const result = await check(ctx, withFlags('no-dead-keys'))

    expect(result.exitCode).toBe(1)
    expect(result.issues.some((entry) => entry.code === 'missing-key')).toBe(true)
  })

  it('reports both file forms for one scope', async () => {
    const ctx = makeContext({ 'site/content/about.yml': 'heroTitle: "Duplicate"\n' })
    const result = await check(ctx, withFlags('no-dead-keys'))

    expect(result.issues.some((entry) => entry.code === 'ambiguous-content-file')).toBe(true)
    expect(result.exitCode).toBe(1)
  })

  it('reports naming violations in content', async () => {
    const ctx = makeContext({ 'site/content/contact.yml': 'Hero_Title: "x"\n' })
    const result = await check(ctx, withFlags('no-dead-keys'))

    expect(result.issues.some((entry) => entry.code === 'not-camel-case')).toBe(true)
  })

  it('reports dead keys unless suppressed', async () => {
    const ctx = makeContext()

    expect((await check(ctx, noArgs)).issues.some((entry) => entry.code === 'dead-key')).toBe(true)
    expect(
      (await check(ctx, withFlags('no-dead-keys'))).issues.some((entry) => entry.code === 'dead-key'),
    ).toBe(false)
  })
})

describe('check on broken and undeclared content', () => {
  it('names every unreadable file instead of passing or stopping at the first', async () => {
    const ctx = makeContext({
      'site/content/contact.yml': 'heroTitle: "unclosed\n',
      'site/content/_collections/posts/second.yml': 'title: "unclosed\n',
    })
    const result = await check(ctx, withFlags('no-dead-keys'))
    const files = result.issues.filter((entry) => entry.code === 'yaml-invalid').map((entry) => entry.file)

    expect(files).toEqual(['content/contact.yml', 'content/_collections/posts/second.yml'])
    expect(result.exitCode).toBe(1)
  })

  it('warns about an image host the config does not allow', async () => {
    const result = await check(makeContext(), withFlags('no-dead-keys'))
    const hosts = result.issues.filter((entry) => entry.code === 'image-host')

    expect(hosts).toHaveLength(1)
    expect(hosts[0]).toMatchObject({ severity: 'warning', file: 'content/about/_index.yml' })
    expect(hosts[0]?.message).toContain('evil.example.org')
  })
})

describe('i18n', () => {
  it('reports parity gaps without failing when the default locale has the key', async () => {
    const result = await i18n(makeContext(), noArgs)

    expect(result.issues.some((entry) => entry.code === 'locale-parity')).toBe(true)
    expect(result.exitCode).toBe(0)
  })

  it('fails when a key exists only outside the default locale', async () => {
    const ctx = makeContext({ 'site/content/de/_index.yml': 'heroTitle: "Hallo!"\nonlyDe: "x"\n' })
    expect((await i18n(ctx, noArgs)).exitCode).toBe(1)
  })

  it('says there is nothing to compare for one locale', async () => {
    const single = resolveConfig({ ...baseConfig, locales: ['en'] }).config
    const fs = memoryFs(defaultFiles)
    const ctx: CliContext = {
      root: 'site',
      configPath: 'x',
      config: single,
      warnings: [],
      fs,
      store: new ContentStore({ root: 'site', config: single, fs, cache: false }),
    }

    const result = await i18n(ctx, noArgs)
    expect(result.lines[0]).toContain('nothing to compare')
    expect(result.exitCode).toBe(0)
  })
})

describe('types', () => {
  it('writes the manifest, declarations and image hosts', async () => {
    const ctx = makeContext()
    await types(ctx, noArgs)

    const manifest = JSON.parse(ctx.fs.readFile('site/.copy-ink/manifest.json'))
    expect(manifest.version).toBe(1)
    expect(manifest.entries.length).toBeGreaterThan(0)

    expect(ctx.fs.readFile('site/.copy-ink/copy-ink-env.d.ts')).toContain("declare module 'copy-ink'")
    expect(JSON.parse(ctx.fs.readFile('site/.copy-ink/image-hosts.json'))).toEqual(['cdn.example.com'])
  })

  it('reports repo-relative paths', async () => {
    const result = await types(makeContext(), noArgs)
    expect(result.lines).toContain('Wrote .copy-ink/manifest.json')
  })
})

describe('prune', () => {
  it('finds an image no content file references', () => {
    const ctx = makeContext({ 'site/public/content/about/orphan.png': 'binary' })
    expect(findOrphans(ctx)).toEqual(['content/about/orphan.png'])
  })

  it('treats an image referenced only by another locale as used', () => {
    const ctx = makeContext({
      'site/content/de/about/_index.yml':
        'aboutImg:\n  _type: image\n  src: "de-only.png"\n  alt: "x"\n',
      'site/public/content/de/about/de-only.png': 'binary',
    })

    expect(findOrphans(ctx)).toEqual([])
  })

  it('keeps a collection item image', () => {
    expect(findOrphans(makeContext())).toEqual([])
  })

  it('lists orphans as warnings without deleting by default', async () => {
    const ctx = makeContext({ 'site/public/content/about/orphan.png': 'binary' })
    const result = await prune(ctx, noArgs)

    expect(result.issues[0]?.code).toBe('orphan-image')
    expect(ctx.fs.exists('site/public/content/about/orphan.png')).toBe(true)
    expect(result.lines.some((line) => line.includes('--delete'))).toBe(true)
  })

  it('deletes on --delete and leaves referenced images alone', async () => {
    const ctx = makeContext({ 'site/public/content/about/orphan.png': 'binary' })
    await prune(ctx, withFlags('delete'))

    expect(ctx.fs.exists('site/public/content/about/orphan.png')).toBe(false)
    expect(ctx.fs.exists('site/public/content/about/hero.png')).toBe(true)
  })
})

describe('prune keeps what it cannot rule out', () => {
  const image = { 'site/public/content/about/used.png': 'binary' }

  it.each([
    ['an image node', { 'site/content/contact.yml': 'img:\n  _type: image\n  src: /content/about/used.png\n' }],
    ['Markdown', { 'site/content/contact.yml': 'body: "See [this](/content/about/used.png)."\n' }],
    ['a component', { 'site/app/logo.tsx': 'export default () => <img src="/content/about/used.png" />\n' }],
    ['a collection the config forgot', { 'site/content/_collections/old/a.yml': 'x: /content/about/used.png\n' }],
  ])('counts an absolute path in %s', (_where, files) => {
    expect(findOrphans(makeContext({ ...image, ...files }))).toEqual([])
  })

  it('refuses to delete anything while a content file is unreadable', async () => {
    const ctx = makeContext({ 'site/content/about/_index.yml': 'aboutImg: "unclosed\n' })
    const result = await prune(ctx, withFlags('delete'))

    expect(result.exitCode).toBe(1)
    expect(result.issues[0]?.code).toBe('yaml-invalid')
    expect(ctx.fs.exists('site/public/content/about/hero.png')).toBe(true)
  })
})

describe('migrate --locale-folders', () => {
  it('points absolute image paths at where the images went, leaving the rest as written', async () => {
    const ctx = makeContext({
      'site/content/contact.yml':
        "# keep me\nimg:   '/content/about/hero.png'\nother: https://x.test/content/about/hero.png\nnear: /content/about-us/a.png\n",
      'site/app/logo.tsx': 'export default () => <img src="/content/about/hero.png" />\n',
    })
    const result = await migrate(ctx, withFlags('locale-folders'))

    expect(ctx.fs.readFile('site/content/en/contact.yml')).toBe(
      "# keep me\nimg:   '/content/en/about/hero.png'\nother: https://x.test/content/about/hero.png\nnear: /content/about-us/a.png\n",
    )
    expect(result.issues).toMatchObject([{ code: 'image-path-in-code', file: 'app/logo.tsx' }])
  })

  it('plans a pure file move, leaving other locales alone', () => {
    const moves = planLocaleFolders(makeContext())

    expect(moves).toContainEqual({ from: 'site/content/_index.yml', to: 'site/content/en/_index.yml' })
    expect(moves).toContainEqual({
      from: 'site/public/content/about',
      to: 'site/public/content/en/about',
    })
    expect(moves.some((move) => move.from.endsWith('/de'))).toBe(false)
  })

  it('refuses when the project is already foldered', () => {
    expect(() => planLocaleFolders(makeContext({ 'site/content/en/_index.yml': 'a: 1\n' }))).toThrow(
      /already in foldered mode/,
    )
  })

  it('changes nothing on --dry-run', async () => {
    const ctx = makeContext()
    const result = await migrate(ctx, withFlags('locale-folders', 'dry-run'))

    expect(result.lines[0]).toMatch(/^Would move/)
    expect(ctx.fs.exists('site/content/_index.yml')).toBe(true)
  })

  it('moves content and the image mirror together', async () => {
    const ctx = makeContext()
    await migrate(ctx, withFlags('locale-folders'))

    expect(ctx.fs.exists('site/content/en/_index.yml')).toBe(true)
    expect(ctx.fs.exists('site/content/_index.yml')).toBe(false)
    expect(ctx.fs.exists('site/public/content/en/about/hero.png')).toBe(true)
    expect(ctx.fs.exists('site/content/de/_index.yml')).toBe(true)
    expect(ctx.store.layout).toBe('foldered')
  })

  it('shows usage without the flag', async () => {
    const result = await migrate(makeContext(), noArgs)
    expect(result.exitCode).toBe(1)
    expect(result.lines[0]).toContain('--locale-folders')
  })
})

describe('scaffold edits', () => {
  it('wires a root layout after its imports, multi-line ones included', () => {
    const source = "import type { Metadata } from 'next'\nimport {\n  Geist,\n} from 'next/font/google'\n\nexport default () => (\n  <html>\n    <body>\n      {children}\n    </body>\n  </html>\n)\n"
    const wiring = wireRootLayout(source, '../copy-ink.setup')

    expect(wiring.status).toBe('wired')
    const wired = wiring.status === 'wired' ? wiring.source : ''

    // Cutting a multi-line import in half is the failure mode worth guarding.
    expect(wired).toContain("import {\n  Geist,\n} from 'next/font/google'\n")
    expect(wired).toContain("import { CopyInkScripts } from 'copy-ink/server'")
    expect(wired).toContain("import '../copy-ink.setup'")
    expect(wired).toContain('      <CopyInkScripts />\n    </body>')
  })

  it('gives the component its own line when the body was written inline', () => {
    const wiring = wireRootLayout('export default () => (\n  <html>\n    <body>{children}</body>\n  </html>\n)\n', './s')

    expect(wiring.status === 'wired' && wiring.source).toContain(
      '    <body>{children}\n      <CopyInkScripts />\n    </body>',
    )
  })

  it('stays below a directive when there is no import to follow', () => {
    const wiring = wireRootLayout("'use client'\nexport default () => <body></body>\n", './s')

    expect(wiring.status === 'wired' && wiring.source.startsWith("'use client'\nimport {")).toBe(true)
  })

  it('leaves an already-wired layout alone', () => {
    expect(wireRootLayout('<body><CopyInkScripts /></body>', './s').status).toBe('already')
  })

  it('refuses a layout it cannot anchor to', () => {
    expect(wireRootLayout('export default () => <div />', './s').status).toBe('unrecognised')
  })

  it('adds .copy-ink to tsconfig include in place', () => {
    expect(addTsconfigInclude('{\n  "include": [\n    "next-env.d.ts"\n  ]\n}\n')).toBe(
      '{\n  "include": [\n    ".copy-ink/*.d.ts",\n    "next-env.d.ts"\n  ]\n}\n',
    )
    expect(addTsconfigInclude('{ "include": ["a"] }')).toBe('{ "include": [".copy-ink/*.d.ts", "a"] }')
  })

  it('leaves a tsconfig with no include, or one already listing it, alone', () => {
    expect(addTsconfigInclude('{ "include": [".copy-ink/*.d.ts"] }')).toBeNull()
    expect(addTsconfigInclude('{ "compilerOptions": {} }')).toBeNull()
  })

  it('repairs a bare .copy-ink, which TypeScript expands to nothing', () => {
    expect(addTsconfigInclude('{ "include": ["a", ".copy-ink"], "exclude": [".copy-ink"] }')).toBe(
      '{ "include": ["a", ".copy-ink/*.d.ts"], "exclude": [".copy-ink"] }',
    )
    expect(tsconfigStatus('{ "include": [".copy-ink"] }')).toBe('bare')
    expect(tsconfigStatus('{ "include": [".copy-ink/**/*"] }')).toBe('included')
    expect(tsconfigStatus('{ "exclude": [".copy-ink"] }')).toBe('missing')
  })

  it('never leaves a trailing comma in an empty include', () => {
    const updated = addTsconfigInclude('{ "include": [] }')

    expect(updated).toBe('{ "include": [".copy-ink/*.d.ts"] }')
    expect(() => JSON.parse(updated!)).not.toThrow()
  })

  it('adds a types hook only for the scripts a project has', () => {
    const updated = addTypesScripts('{\n  "scripts": { "build": "next build" }\n}\n')

    expect(JSON.parse(updated!).scripts).toEqual({
      build: 'next build',
      prebuild: 'copy-ink types',
    })
    expect(addTypesScripts('{\n  "scripts": { "build": "x", "prebuild": "mine" }\n}\n')).toBeNull()
    expect(addTypesScripts('{ "name": "x" }')).toBeNull()
  })

  it('appends .copy-ink to a gitignore once', () => {
    expect(addGitignoreEntry('node_modules')).toBe('node_modules\n.copy-ink/\n')
    expect(addGitignoreEntry('node_modules\n.copy-ink/\n')).toBeNull()
  })
})

describe('init', () => {
  const scaffolded = [
    'site/copy-ink.config.ts',
    'site/copy-ink.setup.ts',
    'site/proxy.ts',
    'site/app/api/copy-ink/[...copyInk]/route.ts',
    'site/app/admin/page.tsx',
    'site/content/_index.yml',
  ]

  it('writes every piece of wiring a project is missing', async () => {
    const ctx = makeProject()
    const result = await init(ctx, noArgs)

    for (const file of scaffolded) expect(ctx.fs.exists(file)).toBe(true)
    expect(result.exitCode).toBe(0)
  })

  it('points the route handler at the setup module from its own depth', async () => {
    const ctx = makeProject()
    await init(ctx, noArgs)

    expect(ctx.fs.readFile('site/app/api/copy-ink/[...copyInk]/route.ts')).toContain(
      "import copyInk from '../../../../copy-ink.setup'",
    )
  })

  it('wires the root layout it found', async () => {
    const ctx = makeProject()
    await init(ctx, noArgs)

    const layout = ctx.fs.readFile('site/app/layout.tsx')
    expect(layout).toContain('<CopyInkScripts />')
    expect(layout).toContain("import '../copy-ink.setup'")
  })

  it('updates tsconfig, package scripts and the gitignore', async () => {
    const ctx = makeProject({ 'site/.gitignore': 'node_modules\n' })
    await init(ctx, noArgs)

    expect(ctx.fs.readFile('site/tsconfig.json')).toContain('".copy-ink/*.d.ts"')
    expect(JSON.parse(ctx.fs.readFile('site/package.json')).scripts.predev).toBe('copy-ink types')
    expect(ctx.fs.readFile('site/.gitignore')).toContain('.copy-ink/')
  })

  it('changes nothing on --dry-run', async () => {
    const ctx = makeProject()
    const result = await init(ctx, withFlags('dry-run'))

    expect(ctx.fs.exists('site/copy-ink.config.ts')).toBe(false)
    expect(ctx.fs.readFile('site/app/layout.tsx')).toBe(LAYOUT)
    expect(result.lines.some((line) => line.startsWith('Would write'))).toBe(true)
  })

  it('keeps files it already finds, unless forced', async () => {
    const ctx = makeProject({ 'site/copy-ink.config.mjs': '// mine\n' })
    await init(ctx, noArgs)

    expect(ctx.fs.readFile('site/copy-ink.config.mjs')).toBe('// mine\n')
    expect(ctx.fs.exists('site/copy-ink.config.ts')).toBe(false)

    await init(ctx, withFlags('force'))
    expect(ctx.fs.readFile('site/copy-ink.config.ts')).toContain('defineConfig')
  })

  it('is safe to run twice', async () => {
    const ctx = makeProject()
    await init(ctx, noArgs)
    const layout = ctx.fs.readFile('site/app/layout.tsx')

    await init(ctx, noArgs)
    expect(ctx.fs.readFile('site/app/layout.tsx')).toBe(layout)
  })

  it('follows a src/app project, middleware included', async () => {
    const fs = memoryFs({
      'site/package.json': PACKAGE_JSON,
      'site/tsconfig.json': '{ "include": ["**/*.ts"] }',
      'site/src/app/layout.tsx': LAYOUT,
    })

    await init({ root: 'site', fs }, noArgs)

    expect(fs.exists('site/src/proxy.ts')).toBe(true)
    expect(fs.readFile('site/src/app/layout.tsx')).toContain("import '../../copy-ink.setup'")
  })

  it('writes JavaScript for a project without a tsconfig', async () => {
    const fs = memoryFs({ 'site/package.json': PACKAGE_JSON, 'site/app/layout.js': LAYOUT })
    await init({ root: 'site', fs }, noArgs)

    expect(fs.exists('site/copy-ink.config.mjs')).toBe(true)
    expect(fs.readFile('site/copy-ink.setup.js')).toContain("from './copy-ink.config.mjs'")
    expect(fs.exists('site/app/admin/page.jsx')).toBe(true)
  })

  it('writes middleware.ts for a Next that does not know proxy.ts', async () => {
    const ctx = makeProject({ 'site/node_modules/next/package.json': '{ "version": "15.4.1" }' })
    await init(ctx, noArgs)

    // The installed version wins over the ^16 in package.json.
    expect(ctx.fs.exists('site/proxy.ts')).toBe(false)
    expect(ctx.fs.readFile('site/middleware.ts')).toContain('copyInkMiddleware as middleware')
  })

  it('never adds a second file beside an existing proxy.ts, which would fail the build', async () => {
    const ctx = makeProject({ 'site/proxy.ts': 'export function proxy() {}\n' })
    const result = await init(ctx, noArgs)

    expect(ctx.fs.exists('site/middleware.ts')).toBe(false)
    expect(ctx.fs.readFile('site/proxy.ts')).toBe('export function proxy() {}\n')
    expect(result.issues.some((entry) => entry.code === 'middleware-not-wired')).toBe(true)
  })

  it('finishes when package.json is malformed, leaving that file alone', async () => {
    const ctx = makeProject({ 'site/package.json': '{ "name": "x", }' })
    const result = await init(ctx, noArgs)

    expect(result.issues.map((entry) => entry.code)).toEqual(['package-unreadable'])
    expect(ctx.fs.readFile('site/package.json')).toBe('{ "name": "x", }')
  })

  it('adds no sample beside content that is already there, forced or not', async () => {
    const ctx = makeProject({ 'site/content/_index.yaml': 'a: 1\n' })
    await init(ctx, withFlags('force'))

    expect(ctx.fs.exists('site/content/_index.yml')).toBe(false)
  })

  it('follows the contentDir of a config it keeps', async () => {
    const ctx = makeProject({ 'site/copy-ink.config.ts': "export default { contentDir: './cms/' }\n" })
    await init(ctx, noArgs)

    expect(ctx.fs.exists('site/cms/_index.yml')).toBe(true)
    expect(ctx.fs.exists('site/content')).toBe(false)
  })

  it('warns rather than overwriting middleware that is not copy-ink’s', async () => {
    const ctx = makeProject({ 'site/middleware.ts': 'export function middleware() {}\n' })
    const result = await init(ctx, noArgs)

    expect(ctx.fs.readFile('site/middleware.ts')).toBe('export function middleware() {}\n')
    expect(result.issues.some((entry) => entry.code === 'middleware-not-wired')).toBe(true)
  })

  it('writes a GitHub backend when given a repo', async () => {
    const ctx = makeProject()
    await init(ctx, withOptions({ repo: 'acme/site', locale: 'de' }))

    const written = ctx.fs.readFile('site/copy-ink.config.ts')
    expect(written).toContain("backend: { type: 'github', repo: 'acme/site' }")
    expect(written).toContain("defaultLocale: 'de'")
  })

  it('refuses a repo that is not owner/repo', async () => {
    const result = await init(makeProject(), withOptions({ repo: 'nope' }))

    expect(result.exitCode).toBe(1)
    expect(result.issues[0]?.code).toBe('backend-repo')
  })

  it('refuses a directory that is not a Next project', async () => {
    expect((await init({ root: 'site', fs: memoryFs() }, noArgs)).issues[0]?.code).toBe(
      'no-package-json',
    )
    expect(
      (await init({ root: 'site', fs: memoryFs({ 'site/package.json': '{}' }) }, noArgs)).issues[0]
        ?.code,
    ).toBe('no-app-dir')
  })

  it('warns when the package is not installed yet', async () => {
    const ctx = makeProject({ 'site/package.json': '{ "dependencies": { "next": "^16.0.0" } }' })
    const result = await init(ctx, noArgs)

    expect(result.issues.some((entry) => entry.code === 'not-installed')).toBe(true)
  })

  it('leaves doctor with nothing to complain about', async () => {
    const ctx = makeProject({ 'site/next.config.mjs': 'export default {}\n' })
    await init(ctx, noArgs)

    const local = resolveConfig({ ...baseConfig, images: { allowedHosts: [] } }).config
    const result = await doctor(
      {
        root: 'site',
        configPath: 'site/copy-ink.config.ts',
        config: local,
        warnings: [],
        fs: ctx.fs,
        store: new ContentStore({ root: 'site', config: local, fs: ctx.fs, cache: false }),
      },
      noArgs,
    )

    expect(result.issues).toEqual([])
  })
})

describe('doctor', () => {
  it('reports each missing piece of wiring', async () => {
    const result = await doctor(makeContext(), noArgs)
    const codes = result.issues.map((entry) => entry.code)

    expect(codes).toContain('middleware-missing')
    expect(codes).toContain('setup-missing')
    expect(codes).toContain('scripts-missing')
    expect(codes).toContain('handler-missing')
    expect(result.exitCode).toBe(1)
  })

  it('catches a route handler mounted without its runtime', async () => {
    // A route handler is a separate entry point, so the layout importing the
    // setup module does not register anything for it — this fails at request
    // time rather than at build time, which is exactly what doctor is for.
    const ctx = makeContext({
      'site/app/api/copy-ink/[...copyInk]/route.ts':
        "import { createCopyInkHandler } from 'copy-ink/server'\nexport const { GET, POST } = createCopyInkHandler()\n",
    })

    const result = await doctor(ctx, noArgs)
    const handler = result.issues.find((entry) => entry.code === 'handler-not-wired')

    expect(handler?.severity).toBe('error')
    expect(handler?.hint).toContain('createCopyInkHandler(copyInk)')
  })

  it('is satisfied once the project is wired up', async () => {
    const ctx = makeContext({
      'site/middleware.ts': "export { copyInkMiddleware as middleware } from 'copy-ink/middleware'\n",
      'site/copy-ink.setup.ts':
        "import { setupCopyInk } from 'copy-ink/server'\nexport default setupCopyInk({})\n",
      'site/app/layout.tsx':
        "import { CopyInkScripts } from 'copy-ink/server'\nexport default () => <CopyInkScripts />\n",
      'site/app/api/copy-ink/[...copyInk]/route.ts':
        "import { createCopyInkHandler } from 'copy-ink/server'\nimport copyInk from '../../../../copy-ink.setup'\nexport const { GET, POST } = createCopyInkHandler(copyInk)\n",
      'site/next.config.mjs':
        "import hosts from './.copy-ink/image-hosts.json' with { type: 'json' }\nexport default { images: { remotePatterns: hosts } }\n",
      'site/tsconfig.json': '{ "include": ["app", ".copy-ink"] }',
    })

    expect((await doctor(ctx, noArgs)).issues.filter((entry) => entry.severity === 'error')).toEqual([])
  })

  it('rejects a static export with the GitHub backend', async () => {
    const githubConfig = resolveConfig({
      ...baseConfig,
      backend: { type: 'github', repo: 'org/site' },
    }).config

    const fs = memoryFs({
      ...defaultFiles,
      'site/next.config.mjs': "export default { output: 'export' }\n",
    })

    const result = await doctor(
      {
        root: 'site',
        configPath: 'x',
        config: githubConfig,
        warnings: [],
        fs,
        store: new ContentStore({ root: 'site', config: githubConfig, fs, cache: false }),
      },
      noArgs,
    )

    expect(result.issues.some((entry) => entry.code === 'static-export')).toBe(true)
  })

  it('warns when next.config does not wire remotePatterns', async () => {
    const result = await doctor(makeContext({ 'site/next.config.mjs': 'export default {}\n' }), noArgs)
    expect(result.issues.some((entry) => entry.code === 'remote-patterns')).toBe(true)
  })
})

describe('doctor on proxy.ts', () => {
  const next = (version: string) => ({ 'site/node_modules/next/package.json': `{ "version": "${version}" }` })
  const proxy = { 'site/proxy.ts': "export { copyInkProxy as proxy } from 'copy-ink/middleware'\n" }
  const middleware = {
    'site/middleware.ts': "export { copyInkMiddleware as middleware } from 'copy-ink/middleware'\n",
  }
  const codes = async (files: Record<string, string>) =>
    (await doctor(makeContext(files), noArgs)).issues
      .map((entry) => entry.code)
      .filter((code) => /middleware|proxy/.test(code))

  it('accepts a wired proxy.ts', async () => {
    expect(await codes({ ...next('16.5.3'), ...proxy })).toEqual([])
  })

  it('accepts middleware.ts before Next 16 and calls it deprecated after', async () => {
    expect(await codes({ ...next('15.4.1'), ...middleware })).toEqual([])
    expect(await codes({ ...next('16.5.3'), ...middleware })).toEqual(['middleware-deprecated'])
  })

  it('reports both files at once, and a proxy.ts Next will not run', async () => {
    expect(await codes({ ...next('16.5.3'), ...proxy, ...middleware })).toEqual(['middleware-conflict'])
    expect(await codes({ ...next('15.4.1'), ...proxy })).toEqual(['proxy-unsupported'])
  })
})

describe('doctor on tsconfig', () => {
  it('flags the bare include that loads nothing', async () => {
    const result = await doctor(makeContext({ 'site/tsconfig.json': '{ "include": [".copy-ink"] }' }), noArgs)
    expect(result.issues.find((entry) => entry.code === 'tsconfig-include')?.message).toContain('matches no files')
  })
})

describe('project environment', () => {
  it('reads the files Next reads, strongest first, below the real environment', () => {
    const fs = memoryFs({
      'site/.env.local': 'COPY_INK_A=local\nCOPY_INK_B=local\n',
      'site/.env': 'COPY_INK_B=base\nCOPY_INK_C=base\nOTHER=1\n',
    })
    const { values, files } = readProjectEnv('site', fs, { COPY_INK_A: 'real' })

    expect(values).toMatchObject({ COPY_INK_A: 'real', COPY_INK_B: 'local', COPY_INK_C: 'base' })
    expect(files).toEqual(['.env.local', '.env'])
  })

  it('parses quotes, comments, exports and a multi-line key', () => {
    expect(parseEnv('# no\nexport A=1 # yes\nB="x # y"\nC=\nKEY="-----BEGIN\nabc\n-----END"\n')).toEqual({
      A: '1',
      B: 'x # y',
      C: '',
      KEY: '-----BEGIN\nabc\n-----END',
    })
  })

  it('satisfies doctor with credentials from .env.local', async () => {
    const github = resolveConfig({ ...baseConfig, backend: { type: 'github', repo: 'org/site' } }).config
    const ctx = makeContext({
      'site/.env.local':
        'COPY_INK_GITHUB_TOKEN=a\nCOPY_INK_GITHUB_CLIENT_ID=b\nCOPY_INK_GITHUB_CLIENT_SECRET=c\nCOPY_INK_SESSION_SECRET=d\n',
    })
    const result = await doctor({ ...ctx, config: github }, noArgs)
    const codes = result.issues.map((entry) => entry.code)

    expect(codes).not.toContain('github-credentials')
    expect(codes).not.toContain('oauth-credentials')
    expect(result.lines.some((line) => line.includes('.env.local'))).toBe(true)
  })
})

describe('run', () => {
  it('prints help and succeeds for --help', async () => {
    const log = vi.fn()
    expect(await run(['--help'], { log, error: vi.fn() })).toBe(0)
    expect(log.mock.calls[0]?.[0]).toContain('copy-ink <command>')
  })

  it('fails with usage when given no command', async () => {
    expect(await run([], { log: vi.fn(), error: vi.fn() })).toBe(1)
  })

  it('fails for an unknown command', async () => {
    const error = vi.fn()
    expect(await run(['frobnicate'], { log: vi.fn(), error })).toBe(1)
    expect(error.mock.calls[0]?.[0]).toContain('Unknown command')
  })

  it('reports a missing config rather than throwing', async () => {
    const error = vi.fn()
    const code = await run(['check', '--root=/definitely/not/a/project'], { log: vi.fn(), error })

    expect(code).toBe(1)
    expect(error.mock.calls[0]?.[0]).toContain('No config found')
  })

  it('lists every documented command in the help text', () => {
    for (const command of ['init', 'check', 'i18n', 'types', 'prune', 'migrate', 'doctor']) {
      expect(helpText()).toContain(`copy-ink ${command}`)
    }
  })
})
