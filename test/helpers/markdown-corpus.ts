import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'

/** mulberry32: small, fast and the same everywhere, so a failure has a seed. */
export function random(seed: number) {
  let state = seed
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (below: number): number => Math.floor(next() * below)
  return { next, int, pick: <T>(from: readonly T[]): T => from[int(from.length)]!, chance: (p: number): boolean => next() < p }
}
export type Random = ReturnType<typeof random>

const WORDS = [
  'Ton', 'glaze', 'Öffnung', 'größer', '5 * 3', 'a_b_c', 'Fisch & Chips', '&amp;', '&copy; 2026', 'x < y', 'kiln.', '(open)',
  'naïve', '日本語', '👩‍🚀', '\\*star\\*', '[draft]', 'e.g.', '100%', '#tag', 'it’s', '“so”', 'C:\\temp', '~5', '!', 'a|b', '1.', '-', '+',
  '=', 'www.example.com', 'https://example.com/a_b', 'me@example.com', '&nbsp;', '<b>raw</b>', '<!-- note -->', '`', '*', '__', '\\', 'end\\',
]

function inline(r: Random, depth = 0): string {
  const parts = Array.from({ length: 1 + r.int(5) }, () => {
    if (depth > 2 || r.chance(0.6)) return r.pick(WORDS)
    const inner = inline(r, depth + 1)
    return r.pick([
      () => `**${inner}**`,
      () => `__${inner}__`,
      () => `*${inner}*`,
      () => `_${inner}_`,
      () => `***${inner}***`,
      () => `~~${inner}~~`,
      () => `\`${r.pick(['code', 'a*b', '&amp;', 'x  y'])}\``,
      () => '`` a`b ``',
      () => `[${inner}](/about)`,
      () => `[${inner}](https://example.com/x_y "A \\"title\\"")`,
      () => `[${inner}][ref]`,
      () => '[ref]',
      () => `[${inner}](javascript:alert)`,
      () => `![${r.pick(WORDS)}](/a.png)`,
      () => '<https://example.com>',
    ])()
  })
  return parts.join(r.pick([' ', ' ', ' ', '', '  ', '\n', '  \n', '\\\n']))
}

const oneLine = (r: Random): string => inline(r).replace(/\s*\\?\n\s*/g, ' ')

function list(r: Random, depth = 0): string {
  const ordered = r.chance(0.4)
  const bullet = r.pick(['-', '*', '+'])
  const space = r.pick([' ', ' ', '  ', '   '])
  const gap = r.chance(0.25) ? '\n\n' : '\n'
  const start = r.pick([1, 1, 1, 3, 9])
  const same = r.chance(0.2)
  return Array.from({ length: 1 + r.int(4) }, (_, index) => {
    const marker = (ordered ? `${same ? start : start + index}${r.chance(0.05) ? ')' : '.'}` : bullet) + space
    const indent = ' '.repeat(marker.length)
    let body = r.chance(0.05) ? '' : inline(r)
    if (r.chance(0.1)) body += `\n\n${inline(r)}`
    if (depth < 3 && r.chance(0.25)) body += `\n${list(r, depth + 1)}`
    if (r.chance(0.03)) body += '\n\n```\ncode\n```'
    if (r.chance(0.03)) body = `[ ] ${body}`
    return marker + body.replace(/\n(?!\n)/g, `\n${indent}`)
  }).join(gap)
}

function table(r: Random): string {
  const columns = 1 + r.int(3)
  const row = (cells: string[]): string => r.pick([`| ${cells.join(' | ')} |`, `|${cells.join('|')}|`, cells.length > 1 ? cells.join(' | ') : `| ${cells[0]} |`])
  const cells = (): string[] => Array.from({ length: columns }, () => (r.chance(0.1) ? '' : oneLine(r).replace(/\|/g, '\\|')))
  return [row(cells()), row(Array.from({ length: columns }, () => r.pick(['---', ':--', ':-:', '--:', '-']))), ...Array.from({ length: r.int(4) }, () => row(cells()))].join('\n')
}

export function block(r: Random): string {
  return r.pick([
    () => inline(r), () => inline(r), () => inline(r), () => inline(r),
    () => `${'#'.repeat(1 + r.int(6))} ${oneLine(r)}${r.chance(0.2) ? ' ##' : ''}`,
    () => `${oneLine(r)}\n${r.pick(['===', '---'])}`,
    () => list(r), () => list(r), () => list(r),
    () => table(r),
    () => `${inline(r)}\n\n${list(r)}`.replace(/^/gm, r.pick(['> ', '>', '> '])),
    () => inline(r).replace(/^/gm, '> '),
    () => r.pick(['---', '***', '_ _ _']),
    () => '```js\nconst a = `**x**`\n\n\nb\n```',
    () => '    indented\n    code',
    () => '<div class="x">\n  <p>Raw *html*</p>\n</div>',
    () => '<!-- a\n\ncomment -->',
    () => '[^1]: A footnote',
    () => '- [ ] todo\n- [x] done',
    () => '> > twice\n>\n> once',
  ])()
}

export function document(r: Random): string {
  const blocks = Array.from({ length: 1 + r.int(7) }, () => block(r))
  let text = (r.chance(0.1) ? '\n' : '') + blocks.join(r.pick(['\n\n', '\n\n', '\n\n\n', '\n', '\n \n']))
  text += r.pick(['', '\n', '\n\n', '  \n'])
  if (r.chance(0.4)) text += '\n[ref]: https://example.com/ref "Reference"\n'
  return r.chance(0.1) ? text.replace(/\n/g, '\r\n') : text
}

/** Every rich text the example sites come with. */
export function siteTexts(folder: string): Array<readonly [string, string]> {
  const found: Array<readonly [string, string]> = []
  const visit = (name: string, value: unknown): void => {
    if (typeof value === 'string') found.push([name, value])
    else if (value && typeof value === 'object') Object.entries(value).forEach(([key, inner]) => visit(`${name}:${key}`, inner))
  }
  for (const entry of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
    if (/\.ya?ml$/.test(entry)) visit(entry, parse(readFileSync(join(folder, entry), 'utf8')))
  }
  return found
}
