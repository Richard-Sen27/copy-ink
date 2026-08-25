import { describe, expect, it, vi } from 'vitest'
import { resolveConfig } from '../../src/config/resolve.js'
import { ContentStore } from '../../src/content/store.js'
import { issue } from '../../src/core/errors.js'
import { memoryFs, type ContentFs } from '../../src/core/fs.js'
import { check } from '../../src/cli/commands/check.js'
import { doctor } from '../../src/cli/commands/doctor.js'
import { i18n } from '../../src/cli/commands/i18n.js'
import { migrate, planLocaleFolders } from '../../src/cli/commands/migrate.js'
import { findOrphans, prune } from '../../src/cli/commands/prune.js'
import { types } from '../../src/cli/commands/types.js'
import type { CliContext } from '../../src/cli/context.js'
import { findConfigFile } from '../../src/cli/context.js'
import { helpText, parseArgs, run } from '../../src/cli/index.js'
import { formatIssues, summarise, useColour } from '../../src/cli/report.js'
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

describe('migrate --locale-folders', () => {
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
    for (const command of ['check', 'i18n', 'types', 'prune', 'migrate', 'doctor']) {
      expect(helpText()).toContain(`copy-ink ${command}`)
    }
  })
})
