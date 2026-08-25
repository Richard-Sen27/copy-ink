import type { Issue } from '../core/errors.js'

const COLOURS = {
  reset: '\u001b[0m',
  dim: '\u001b[2m',
  red: '\u001b[31m',
  yellow: '\u001b[33m',
  green: '\u001b[32m',
  bold: '\u001b[1m',
}

export interface ReportOptions {
  readonly colour?: boolean
}

function paint(text: string, colour: keyof typeof COLOURS, enabled: boolean): string {
  return enabled ? `${COLOURS[colour]}${text}${COLOURS.reset}` : text
}

export function useColour(env: Record<string, string | undefined> = process.env): boolean {
  if (env.NO_COLOR !== undefined) return false
  if (env.FORCE_COLOR !== undefined) return true
  return process.stdout?.isTTY === true
}

function location(issue: Issue): string {
  if (!issue.file) return ''
  const line = issue.line === undefined ? '' : `:${issue.line}`
  const column = issue.column === undefined ? '' : `:${issue.column}`
  return `${issue.file}${line}${column}`
}

/** Formats issues the way a dev expects from a linter: grouped, with a hint. */
export function formatIssues(issues: readonly Issue[], options: ReportOptions = {}): string {
  const colour = options.colour ?? false
  if (issues.length === 0) return ''

  const lines: string[] = []

  for (const issue of issues) {
    const marker =
      issue.severity === 'error'
        ? paint('error', 'red', colour)
        : paint('warning', 'yellow', colour)

    const where = location(issue)
    lines.push(`  ${marker}  ${issue.message}`)
    if (where) lines.push(`         ${paint(where, 'dim', colour)}`)
    if (issue.hint) lines.push(`         ${paint(issue.hint, 'dim', colour)}`)
  }

  return lines.join('\n')
}

export function summarise(issues: readonly Issue[], options: ReportOptions = {}): string {
  const colour = options.colour ?? false
  const errors = issues.filter((issue) => issue.severity === 'error').length
  const warnings = issues.length - errors

  if (issues.length === 0) return paint('No problems found.', 'green', colour)

  const parts: string[] = []
  if (errors > 0) parts.push(paint(`${errors} error${errors === 1 ? '' : 's'}`, 'red', colour))
  if (warnings > 0) {
    parts.push(paint(`${warnings} warning${warnings === 1 ? '' : 's'}`, 'yellow', colour))
  }

  return parts.join(', ')
}
