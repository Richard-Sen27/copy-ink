import { BREAK, cleanAddress, OBJECT, piecesOf, SOFT, sameTexts, type Cell, type Line, type Piece } from './model.js'

/**
 * How hard to try. What someone typed is written plainly first, because
 * "5 * 3" needs no backslash; only what does not read back the same is spelled
 * out more. `serialise` picks the first that works.
 *
 * 0: as it was, and new text as typed. 1: new text with escapes. 2: everything
 * with escapes and our own delimiters. 3 and 4: `_` for italic or `__` for
 * bold, where stars would run into each other. 5: character codes, which hold
 * next to anything.
 */
export const EFFORTS = [0, 1, 2, 3, 4, 5] as const
export type Effort = (typeof EFFORTS)[number]

const code = (char: string): string => `&#${char.codePointAt(0)};`

/** Characters that would begin a list, a heading and so on at this point. */
function blockStarts(text: string): Set<number> {
  const at = new Set<number>()
  for (const match of text.matchAll(/(^|[\n\u2028])([ \t]*)([^\n\u2028]*)/g)) {
    const start = match.index + match[1]!.length + match[2]!.length
    const rest = match[3]!
    const number = /^(\d{1,9})[.)](?=\s|$)/.exec(rest)
    if (number) at.add(start + number[1]!.length)
    else if (/^(?:#{1,6}(?=\s|$)|[-+*](?=\s|$)|>|=+\s*$|[-:]+[-:| ]*$|~{3}|`{3})/.test(rest)) at.add(start)
  }
  return at
}

function fenceFor(content: string): { open: string; close: string } {
  const longest = Math.max(0, ...[...content.matchAll(/`+/g)].map((match) => match[0].length))
  const fence = '`'.repeat(longest + 1)
  const pad = /^`|`$|^ .*[^ ].* $/s.test(content) ? ' ' : ''
  return { open: fence + pad, close: pad + fence }
}

const encodeAddress = (href: string): string =>
  cleanAddress(href)
    // `?a=1&copy=2` would come back with a © in it.
    .replace(/\\/g, '\\\\')
    .replace(/&(?=#?\w+;)/g, '&amp;')

function delimiters({ mark }: Piece, content: string, effort: Effort): { open: string; close: string } {
  if (mark.open !== undefined && mark.close !== undefined && (effort < 2 || (mark.type === 'plain' && effort < 5))) {
    return { open: mark.open, close: mark.close }
  }

  switch (mark.type) {
    case 'bold':
      return effort === 4 ? { open: '__', close: '__' } : { open: '**', close: '**' }
    case 'italic':
      return effort === 3 ? { open: '_', close: '_' } : { open: '*', close: '*' }
    case 'code':
      return fenceFor(content)
    case 'link': {
      const title = mark.title ? ` "${mark.title.replace(/["\\]/g, '\\$&').replace(/\n/g, ' ')}"` : ''
      return { open: '[', close: `](${encodeAddress(mark.href ?? '')}${title})` }
    }
    case 'plain':
      return { open: '', close: '' }
  }
}

export function writeText(
  cells: readonly Cell[],
  effort: Effort,
  place: { oneRow?: boolean; inTable?: boolean } = {},
): string {
  const text = cells.map((cell) => cell.char).join('')
  const pieces = piecesOf(cells, effort === 0 ? { trim: 'new', join: false } : { trim: 'all', join: true })
  const starts = effort > 0 ? blockStarts(text) : new Set<number>()
  const formatted = pieces.filter((piece) => piece.mark.type !== 'code')
  const edges = new Set(formatted.flatMap(({ start, end }) => [start - 1, end]))

  const spell = (index: number, inCode: boolean): string => {
    const { char, raw } = cells[index]!
    if (char === OBJECT) return raw ?? ''
    if (char === SOFT) return place.oneRow ? ' ' : (raw ?? '\n')
    if (char === BREAK) return place.oneRow ? ' ' : (raw ?? '\\\n')
    if (raw !== undefined && effort < 2) return raw
    if (inCode || effort === 0) return char

    if (effort === 5) {
      const single = !/[\ud800-\udfff\s]/.test(char)
      const special = /[\\`*_[\]<>&~|!:@.#+=\u00a0-]/.test(char)
      return special || (single && edges.has(index)) ? code(char) : char
    }

    const escaped =
      // The table escapes its own pipes, all of them.
      (/[\\`*_[\]<>&~|]/.test(char) && !(char === '|' && place.inTable)) ||
      starts.has(index) ||
      (char === '!' && formatted.some((piece) => piece.mark.type === 'link' && piece.start === index + 1)) ||
      // These would turn into links by themselves.
      (char === ':' && text.startsWith('//', index + 1)) ||
      (char === '.' && /www$/i.test(text.slice(Math.max(0, index - 3), index))) ||
      char === '@'
    return escaped ? `\\${char}` : char
  }

  const write = (from: number, to: number, inside: readonly Piece[], inCode: boolean): string => {
    let out = ''
    let index = from
    let next = 0
    while (index < to) {
      const piece = inside[next]
      if (!piece || piece.start > index) {
        out += spell(index, inCode)
        index += 1
        continue
      }
      next += 1
      const children: Piece[] = []
      while (next < inside.length && inside[next]!.start < piece.end) children.push(inside[next++]!)
      const content = write(piece.start, piece.end, children, inCode || piece.mark.type === 'code')
      const { open, close } = delimiters(piece, content, effort)
      out += open + content + close
      index = piece.end
    }
    return out
  }

  const written = write(0, cells.length, pieces, false)
  return place.inTable ? written.replace(/\|/g, '\\|') : written
}

export interface LineStyle {
  /** One for each row. Rows beyond that go as deep as the last, without a bullet. */
  readonly prefixes: readonly string[]
  readonly tail: string
}

export function styleOf(line: Line): LineStyle {
  return { prefixes: line.source?.prefixes ?? [''], tail: line.source?.tail ?? '' }
}

export function writeLine(line: Line, effort: Effort = 0, style: LineStyle = styleOf(line)): string {
  const { prefixes, tail } = style
  // Blanks at either end are not shown, and four in front would mean code.
  const drops = ({ char }: Cell): boolean => /[ \t\n\u2028]/.test(char)
  let from = 0
  let to = line.text.length
  while (from < to && drops(line.text[from]!)) from += 1
  while (to > from && drops(line.text[to - 1]!)) to -= 1

  const oneRow = line.kind === 'heading' && !tail.startsWith('\n')
  const deeper = prefixes.length > 1 ? prefixes.at(-1)! : prefixes[0]!.replace(/[^>\s]/g, ' ')
  const rows = writeText(line.text.slice(from, to), effort, { oneRow }).split('\n')
  return rows.map((row, index) => (prefixes[index] ?? deeper) + row).join('\n') + tail
}

export function rowUntouched(cells: readonly Line[]): boolean {
  const source = cells[0]?.cell?.source
  return (
    source !== undefined &&
    source.cells.length === cells.length &&
    cells.every((line, index) => line.cell!.source === source && sameTexts(line.text, source.cells[index]!))
  )
}

export function writeRow(cells: readonly Line[], efforts: readonly Effort[] = [], tidy = false): string {
  const source = cells[0]!.cell!.source
  const texts = cells.map((line, index) =>
    writeText(line.text, efforts[index] ?? 0, { oneRow: true, inTable: true }).replace(/^[ \t]+|[ \t]+$/g, ''),
  )
  const kept = !tidy && source?.cells.length === cells.length && cells.every((line) => line.cell!.source === source)
  if (!kept) return `| ${texts.join(' | ')} |`

  const changed = (index: number): boolean =>
    index in texts && texts[index] !== '' && !sameTexts(cells[index]!.text, source.cells[index]!)

  return source.between
    .map((around, index) => {
      // An empty cell may have been written without room for anything.
      const before = changed(index - 1) && around.startsWith('|') ? ' ' : ''
      const after = changed(index) && around.endsWith('|') ? ' ' : ''
      return before + around + after + (texts[index] ?? '')
    })
    .join('')
}
