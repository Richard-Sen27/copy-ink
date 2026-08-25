import { isCopyInkError } from '../core/errors.js'
import { loadContext } from './context.js'
import { check } from './commands/check.js'
import { doctor } from './commands/doctor.js'
import { i18n } from './commands/i18n.js'
import { migrate } from './commands/migrate.js'
import { prune } from './commands/prune.js'
import { types } from './commands/types.js'
import type { Command, CommandArgs } from './commands/shared.js'
import { formatIssues, summarise, useColour } from './report.js'

const COMMANDS: Record<string, { run: Command; summary: string }> = {
  check: { run: check, summary: 'lint naming, reserved words, file forms, missing and dead keys' },
  i18n: { run: i18n, summary: 'compare locales key by key' },
  types: { run: types, summary: 'regenerate the manifest and TypeScript types' },
  prune: { run: prune, summary: 'find (and with --delete, remove) orphaned images' },
  migrate: { run: migrate, summary: '--locale-folders: move root content into content/<defaultLocale>/' },
  doctor: { run: doctor, summary: 'check config, credentials and Next wiring' },
}

export function parseArgs(argv: readonly string[]): { command: string | null; args: CommandArgs } {
  const flags = new Set<string>()
  const options = new Map<string, string>()
  const positional: string[] = []
  let command: string | null = null

  for (const raw of argv) {
    if (raw.startsWith('--')) {
      const [name, ...rest] = raw.slice(2).split('=')
      if (!name) continue
      if (rest.length > 0) options.set(name, rest.join('='))
      else flags.add(name)
      continue
    }

    if (command === null) command = raw
    else positional.push(raw)
  }

  return { command, args: { flags, options, positional } }
}

export function helpText(): string {
  const rows = Object.entries(COMMANDS)
    .map(([name, { summary }]) => `  copy-ink ${name.padEnd(9)} ${summary}`)
    .join('\n')

  return [
    'copy-ink — git-backed inline CMS for Next.js',
    '',
    'Usage: copy-ink <command> [options]',
    '',
    rows,
    '',
    'Options:',
    '  --config=<path>   use a specific config file',
    '  --root=<path>     run against a different project root',
    '  --help            show this help',
    '',
    '`check` and `i18n` exit non-zero when they find errors, for CI.',
  ].join('\n')
}

export interface RunOptions {
  readonly log?: (message: string) => void
  readonly error?: (message: string) => void
}

export async function run(argv: readonly string[], options: RunOptions = {}): Promise<number> {
  const log = options.log ?? ((message: string) => process.stdout.write(`${message}\n`))
  const fail = options.error ?? ((message: string) => process.stderr.write(`${message}\n`))

  const { command, args } = parseArgs(argv)

  if (command === null || args.flags.has('help') || command === 'help') {
    log(helpText())
    return command === null && !args.flags.has('help') ? 1 : 0
  }

  const entry = COMMANDS[command]
  if (!entry) {
    fail(`Unknown command "${command}".\n`)
    fail(helpText())
    return 1
  }

  const colour = useColour()

  try {
    const ctx = await loadContext({
      ...(args.options.has('root') ? { root: args.options.get('root')! } : {}),
      ...(args.options.has('config') ? { configPath: args.options.get('config')! } : {}),
    })

    const result = await entry.run(ctx, args)

    for (const line of result.lines) log(line)
    if (result.issues.length > 0) {
      log('')
      log(formatIssues(result.issues, { colour }))
    }
    log('')
    log(summarise(result.issues, { colour }))

    return result.exitCode
  } catch (cause) {
    fail(isCopyInkError(cause) ? cause.message : String(cause))
    return 1
  }
}
