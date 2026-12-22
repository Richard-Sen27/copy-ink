import { issue, type Issue } from '../../core/errors.js'
import { listSourceFiles } from '../../manifest/build.js'
import { readProjectEnv } from '../env-files.js'
import { nextMajor, usesProxy } from '../next-version.js'
import { TSCONFIG_INCLUDE, tsconfigStatus } from '../scaffold.js'
import type { Command, CommandResult } from './shared.js'
import { exitCodeFor, MIDDLEWARE_FILES, PROXY_FILES } from './shared.js'

const NEXT_CONFIG_FILES = ['next.config.mjs', 'next.config.js', 'next.config.ts', 'next.config.mts']

function readFirst(
  ctx: Parameters<Command>[0],
  candidates: readonly string[],
): { path: string; source: string } | null {
  for (const candidate of candidates) {
    const path = `${ctx.root}/${candidate}`
    if (ctx.fs.exists(path)) return { path: candidate, source: ctx.fs.readFile(path) }
  }
  return null
}

/**
 * Next 16 renamed `middleware.ts` to `proxy.ts`. It still runs the old name,
 * refuses to build with both, and Next 15 ignores the new one — so which file
 * is right depends on the version installed.
 */
function checkMiddleware(ctx: Parameters<Command>[0], issues: Issue[], lines: string[]): void {
  const major = nextMajor(ctx.root, ctx.fs)
  const modern = usesProxy(major)
  const middleware = readFirst(ctx, MIDDLEWARE_FILES)
  const proxy = readFirst(ctx, PROXY_FILES)

  if (middleware && proxy && modern) {
    issues.push(
      issue('error', 'middleware-conflict', `${middleware.path} and ${proxy.path} both exist, which Next refuses to build.`, {
        file: middleware.path,
        hint: `Move what ${middleware.path} does into ${proxy.path} and delete it.`,
      }),
    )
  }

  if (proxy && !modern) {
    issues.push(
      issue(middleware ? 'warning' : 'error', 'proxy-unsupported', `Next ${major} does not run ${proxy.path}.`, {
        file: proxy.path,
        hint: "Before Next 16 the file is middleware.ts: export { copyInkMiddleware as middleware } from 'copy-ink/middleware'",
      }),
    )
    if (!middleware) return
  }

  const active = modern ? (proxy ?? middleware) : middleware

  if (!active) {
    issues.push(
      issue('error', 'middleware-missing', `No ${modern ? 'proxy' : 'middleware'} file found.`, {
        hint: `copy-ink resolves the current route from a header this file sets. Add ${
          modern
            ? "proxy.ts: export { copyInkProxy as proxy } from 'copy-ink/middleware'"
            : "middleware.ts: export { copyInkMiddleware as middleware } from 'copy-ink/middleware'"
        }`,
      }),
    )
    return
  }

  if (!active.source.includes('copy-ink')) {
    issues.push(
      issue('error', 'middleware-not-wired', `${active.path} does not use copy-ink's middleware.`, {
        file: active.path,
        hint: `Compose it with ${modern ? 'createCopyInkProxy' : 'createCopyInkMiddleware'}({ before }), or re-export ${modern ? 'copyInkProxy' : 'copyInkMiddleware'}.`,
      }),
    )
    return
  }

  lines.push(`${active === proxy ? 'Proxy' : 'Middleware'}: ${active.path}`)

  if (active === middleware && major !== null && modern) {
    issues.push(
      issue('warning', 'middleware-deprecated', `Next ${major} calls this file proxy.ts; ${active.path} still works but is deprecated.`, {
        file: active.path,
        hint: "Rename it, and export { copyInkProxy as proxy } from 'copy-ink/middleware'.",
      }),
    )
  }
}

export const doctor: Command = async (ctx): Promise<CommandResult> => {
  const issues: Issue[] = [...ctx.warnings]
  const lines: string[] = [`Config: ${ctx.store.toRepoPath(ctx.configPath)}`]

  if (!ctx.fs.isDirectory(ctx.store.contentRoot)) {
    issues.push(
      issue('error', 'content-missing', `Content directory "${ctx.config.contentDir}" does not exist.`, {
        hint: `Create it, or set contentDir in ${ctx.configPath}.`,
      }),
    )
  } else {
    lines.push(`Content: ${ctx.config.contentDir}/ (${ctx.store.layout} locale layout)`)
  }

  const nextConfig = readFirst(ctx, NEXT_CONFIG_FILES)

  if (!nextConfig) {
    issues.push(issue('warning', 'next-config-missing', 'No next.config file found.'))
  } else {
    lines.push(`Next config: ${nextConfig.path}`)

    if (/output\s*:\s*['"]export['"]/.test(nextConfig.source) && ctx.config.backend.type === 'github') {
      issues.push(
        issue('error', 'static-export', 'A statically exported site cannot use the GitHub backend.', {
          file: nextConfig.path,
          hint: 'The OAuth code-for-token exchange needs a route handler, which `output: "export"` removes.',
        }),
      )
    }

    if (ctx.config.images.allowedHosts.length > 0 && !nextConfig.source.includes('image-hosts.json')) {
      issues.push(
        issue('warning', 'remote-patterns', 'next.config does not import .copy-ink/image-hosts.json.', {
          file: nextConfig.path,
          hint: "Add: import hosts from './.copy-ink/image-hosts.json' with { type: 'json' } and map it into images.remotePatterns.",
        }),
      )
    }
  }

  checkMiddleware(ctx, issues, lines)

  const sources = listSourceFiles(ctx.root, ctx.fs)
  const setupFile = sources.find((file) =>
    ctx.fs.readFile(`${ctx.root}/${file}`).includes('setupCopyInk('),
  )

  if (!setupFile) {
    issues.push(
      issue('error', 'setup-missing', 'Nothing calls setupCopyInk().', {
        hint: 'Call it at module scope in a module your root layout imports, so it runs once before anything renders.',
      }),
    )
  } else {
    lines.push(`Setup: ${setupFile}`)
  }

  const handlerFile = sources.find((file) =>
    ctx.fs.readFile(`${ctx.root}/${file}`).includes('createCopyInkHandler'),
  )

  if (!handlerFile) {
    issues.push(
      issue('error', 'handler-missing', 'Nothing mounts createCopyInkHandler().', {
        hint: `Add app${ctx.config.apiPath}/[...copyInk]/route.ts — sign-in and publishing both go through it.`,
      }),
    )
  } else {
    const handlerSource = ctx.fs.readFile(`${ctx.root}/${handlerFile}`)

    // A route handler is its own entry point, so the layout's setup import
    // never reaches it. Without the runtime it fails at request time, not build.
    if (/createCopyInkHandler\(\s*\)/.test(handlerSource) && !handlerSource.includes('setup')) {
      issues.push(
        issue('error', 'handler-not-wired', `${handlerFile} calls createCopyInkHandler() with no runtime.`, {
          file: handlerFile,
          hint: 'Pass the value setupCopyInk() returned: createCopyInkHandler(copyInk). A route handler does not share the root layout module graph.',
        }),
      )
    } else {
      lines.push(`Route handler: ${handlerFile}`)
    }
  }

  const scriptsFile = sources.find((file) =>
    ctx.fs.readFile(`${ctx.root}/${file}`).includes('CopyInkScripts'),
  )

  if (!scriptsFile) {
    issues.push(
      issue('warning', 'scripts-missing', 'Nothing renders <CopyInkScripts />.', {
        hint: 'Without it the editor never loads. Render it once inside <body> in the root layout.',
      }),
    )
  }

  if (ctx.config.backend.type === 'github') {
    const { values: env, files } = readProjectEnv(ctx.root, ctx.fs)

    if (files.length > 0) {
      lines.push(`Environment: read from ${files.join(', ')} — your host needs the same values set`)
    }

    const hasApp =
      env.COPY_INK_GITHUB_APP_ID && env.COPY_INK_GITHUB_PRIVATE_KEY && env.COPY_INK_GITHUB_INSTALLATION_ID
    const hasPat = env.COPY_INK_GITHUB_TOKEN

    if (!hasApp && !hasPat) {
      issues.push(
        issue('error', 'github-credentials', 'No GitHub backend credentials in the environment.', {
          hint: 'Set COPY_INK_GITHUB_APP_ID, COPY_INK_GITHUB_PRIVATE_KEY and COPY_INK_GITHUB_INSTALLATION_ID (recommended), or COPY_INK_GITHUB_TOKEN.',
        }),
      )
    } else {
      lines.push(`Backend: github ${ctx.config.backend.repo} (${hasApp ? 'App installation' : 'personal access token'})`)
    }

    if (hasPat && !hasApp) {
      issues.push(
        issue('warning', 'pat-backend', 'A personal access token is in use for commits.', {
          hint: 'A shared token cannot identify who made a change. A GitHub App keeps attribution intact.',
        }),
      )
    }

    if (env.COPY_INK_SESSION_SECRET) {
      lines.push('Sessions: signed cookie')
    } else {
      issues.push(
        issue('warning', 'session-secret', 'No COPY_INK_SESSION_SECRET, so sessions live in one process.', {
          hint: 'On serverless or several instances a client is signed out whenever a request lands elsewhere. Generate one with: openssl rand -base64 32',
        }),
      )
    }

    if (!env.COPY_INK_GITHUB_CLIENT_ID || !env.COPY_INK_GITHUB_CLIENT_SECRET) {
      issues.push(
        issue('error', 'oauth-credentials', 'No GitHub OAuth credentials in the environment.', {
          hint: 'Set COPY_INK_GITHUB_CLIENT_ID and COPY_INK_GITHUB_CLIENT_SECRET so clients can sign in.',
        }),
      )
    }
  } else {
    lines.push('Backend: local (writes straight to the working tree)')
  }

  const tsconfig = readFirst(ctx, ['tsconfig.json'])
  const inclusion = tsconfig ? tsconfigStatus(tsconfig.source) : 'included'
  if (inclusion !== 'included') {
    issues.push(
      issue(
        'warning',
        'tsconfig-include',
        inclusion === 'bare'
          ? 'tsconfig.json includes ".copy-ink", which matches no files.'
          : 'tsconfig.json does not include the generated types.',
        {
          file: 'tsconfig.json',
          hint: `${inclusion === 'bare' ? 'Change it to' : 'Add'} "${TSCONFIG_INCLUDE}"${inclusion === 'bare' ? '' : ' to "include"'} so field types are picked up. TypeScript skips folders that start with a dot.`,
        },
      ),
    )
  }

  if (ctx.config.auth.allowlist.length > 0) {
    lines.push(`Allowlist: ${ctx.config.auth.allowlist.join(', ')}`)
  }

  return { issues, lines, exitCode: exitCodeFor(issues) }
}
