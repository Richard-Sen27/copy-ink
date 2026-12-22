import {
  BREAK,
  isSpace,
  isUntouched,
  OBJECT,
  sameShape,
  type Cell,
  type Doc,
  type Line,
  type Mark,
} from './model.js'
import { parseDoc } from './parse.js'
import { EFFORTS, rowUntouched, styleOf, writeLine, writeRow, type Effort, type LineStyle } from './write.js'

// --- comparing ------------------------------------------------------------------------------

function signature(marks: readonly Mark[]): string {
  return [...new Set(marks
    .filter((mark) => mark.type !== 'plain')
    .map((mark) => (mark.type === 'link' ? `link ${mark.href} ${mark.title ?? ''}` : mark.type)))]
    .sort()
    .join('+')
}

/** What a visitor would see of a line: blanks fold, and a bold blank is a blank. */
export function visible(cells: readonly Cell[]): string {
  const out: string[] = []
  let blank = false
  let last = ''

  for (const cell of cells) {
    if (isSpace(cell.char)) {
      blank = true
      continue
    }
    if (cell.char === BREAK) {
      out.push(BREAK)
      blank = false
      continue
    }
    if (blank && out.length > 0 && out.at(-1) !== BREAK) out.push(' ')
    blank = false
    const now = signature(cell.marks)
    if (now !== last) out.push(`\u0002${now}\u0003`)
    last = now
    out.push(cell.char)
    if (cell.char === OBJECT) out.push(cell.raw ?? '')
  }
  while (out.at(-1) === BREAK) out.pop()
  while (out[0] === BREAK) out.shift()
  return out.join('')
}

function sameLine(a: Line, b: Line): boolean {
  if (!sameShape(a, b)) return false
  if (a.cell && b.cell && (a.cell.row !== b.cell.row || a.cell.column !== b.cell.column)) return false
  if (a.kind === 'rule') return true
  return visible(a.text) === visible(b.text)
}

/**
 * Code by indentation would become part of a list above it. Between fences it
 * looks the same to visitors.
 */
function fenced(markdown: string): string {
  if (!/^(?: {4}|\t)/.test(markdown)) return markdown.trimEnd()
  const body = markdown.trimEnd().replace(/^(?: {4}|\t)/gm, '')
  const fence = '`'.repeat(Math.max(3, ...[...body.matchAll(/`+/g)].map((match) => match[0].length + 1)))
  return `${fence}\n${body}\n${fence}`
}

/**
 * Pairs the lines up with what was read back; null where they disagree, along
 * with the first line that does. Protected blocks next to each other may have
 * become one, as long as nothing in them changed.
 */
function match(lines: readonly Line[], read: readonly Line[]): { pairs: Map<number, Line> } | { wrong: number } {
  const pairs = new Map<number, Line>()
  let at = 0
  let index = 0
  const blocks = (from: readonly Line[], start: number): { end: number; content: string } => {
    let end = start
    while (from[end]?.kind === 'block') end += 1
    return { end, content: from.slice(start, end).map((line) => fenced(line.markdown)).join('\n').replace(/\n[ \t\n]*/g, '\n') }
  }

  while (index < lines.length) {
    const line = lines[index]!
    if (line.kind === 'block') {
      const mine = blocks(lines, index)
      const theirs = blocks(read, at)
      if (mine.content !== theirs.content) return { wrong: index }
      index = mine.end
      at = theirs.end
      continue
    }
    if (!read[at] || !sameLine(line, read[at]!)) return { wrong: index }
    pairs.set(line.id, read[at]!)
    index += 1
    at += 1
  }
  return at === read.length ? { pairs } : { wrong: lines.length - 1 }
}

const isEmpty = (line: Line): boolean =>
  (line.kind === 'paragraph' || line.kind === 'heading') && !isUntouched(line) && visible(line.text) === ''

/** A list cannot begin two levels deep, or with the second half of an entry. */
export function settleList(line: Line, above: Line | undefined): Line {
  const { list } = line
  if (!list) return line
  const parent = above?.list && above.quote === line.quote ? above.list.level : 0
  if (list.more) {
    if (parent === 0) return { ...line, list: null }
    return parent < list.level ? { ...line, list: { ...list, level: parent } } : line
  }
  return list.level > parent + 1 ? { ...line, list: { ...list, level: parent + 1 } } : line
}

/**
 * The lines there will be in the file. Markdown has no empty paragraphs, and
 * without them some entries may have lost the one they were nested in.
 */
export function written(lines: readonly Line[]): Line[] {
  const out: Line[] = []
  for (const line of lines) {
    if (!isEmpty(line)) out.push(settleList(line, out.at(-1)))
  }
  return out
}

// --- one line ----------------------------------------------------------------------------------

/** The indentation it came with, as long as it is still the same kind of line. */
const keptStyle = (line: Line): LineStyle | null => (keepsShape(line) ? styleOf(line) : null)
const keepsShape = (line: Line): boolean => line.source !== null && sameShape(line, line.source.line)

const settled = new WeakMap<readonly Cell[], Map<string, Effort>>()

/** The least effort that reads back as the same text. */
function effortFor(line: Line, definitions: string): Effort {
  const tail = keptStyle(line)?.tail.trimEnd() ?? ''
  const shape = [line.kind, line.depth, Boolean(line.list), tail, definitions].join('\n')
  const known = settled.get(line.text) ?? new Map<string, Effort>()
  settled.set(line.text, known)
  const before = known.get(shape)
  if (before !== undefined) return before

  const context = definitions ? `\n\n${definitions}` : ''
  const works = (effort: Effort): boolean => {
    let source: string
    if (line.kind === 'cell') {
      source = `${writeRow([{ ...line, cell: { ...line.cell!, source: undefined } }], [effort])}\n| --- |`
    } else {
      const marks = line.kind === 'heading' && !tail.startsWith('\n') ? `${'#'.repeat(line.depth)} ` : line.list ? '- ' : ''
      source = writeLine(line, effort, { prefixes: [marks], tail })
    }
    const [first, second] = parseDoc(source + context)?.lines ?? []
    return (
      first?.kind === line.kind &&
      (second === undefined || second.kind === 'block') &&
      visible(first.text) === visible(line.text)
    )
  }

  const effort = EFFORTS.find(works) ?? 5
  known.set(shape, effort)
  return effort
}

// --- all of them ----------------------------------------------------------------------------------

const BULLET = /(?:([-*+])|(\d{1,9})([.)]))([ \t]*)$/

/** The entries of one list, whose bullets have to match. */
interface Group {
  readonly lines: Line[]
  readonly ordered: boolean
  char: string | null
}

/** For a new list right above or below a protected one, which it must not run into. */
function otherChar(lines: readonly Line[], index: number, ordered: boolean): string | null {
  let end = index
  while (lines[end]?.list) end += 1
  const taken = [lines[index - 1], lines[end]].map((line) =>
    line?.kind === 'block' ? /^ {0,3}(?:[-*+]|\d{1,9}([.)]))[ \t]/.exec(line.markdown) : null,
  )
  const chars = taken.map((found) => found?.[1] ?? found?.[0].trim())
  return (ordered ? ['.', ')'] : ['-', '*', '+']).find((char) => !chars.includes(char)) ?? null
}

function groupsOf(lines: readonly Line[]): Map<Line, Group> {
  const groups = new Map<Line, Group>()
  let open: Group[] = []
  let quote = false

  for (const [index, line] of lines.entries()) {
    if (!line.list || line.quote !== quote) open = []
    quote = line.quote
    if (!line.list || line.list.more) continue

    const { level, ordered } = line.list
    const match = BULLET.exec(keptStyle(line)?.prefixes[0] ?? '')
    const char = match ? (match[1] ?? match[3]!) : null
    let group = open[level - 1]
    // `-` right after `*` is how two lists are kept apart.
    if (!group || group.ordered !== ordered || (char && group.char && char !== group.char)) {
      group = { lines: [], ordered, char: char ?? otherChar(lines, index, ordered) }
    }
    group.char ??= char
    group.lines.push(line)
    open = [...open.slice(0, level - 1), group]
    groups.set(line, group)
  }
  return groups
}

const follows = (a: Line, b: Line): boolean => a.gapTo === b.id && keepsShape(a) && keepsShape(b)

function numbersOf(group: Group, lines: readonly Line[]): number[] {
  const own = group.lines.map((line) => (keepsShape(line) ? line.source!.number : null))
  const first = group.lines[0]!
  const range = lines.slice(lines.indexOf(first), lines.indexOf(group.lines.at(-1)!) + 1)
  const unchanged =
    own.every((number) => number !== null) &&
    group.lines.every((line, index) => line.source!.firstInList === (index === 0)) &&
    range.every((line, index) => index === 0 || follows(range[index - 1]!, line))
  if (unchanged) return own as number[]

  const known = own.filter((number) => number !== null)
  const start =
    own[0] != null && first.source!.firstInList
      ? own[0]
      : first.source === null && first.number !== null
        ? first.number
        : (group.lines.find(keepsShape)?.source!.listStart ?? 1)
  // `1.` in front of every entry is a habit worth keeping.
  const same = known.length > 1 && known.every((number) => number === known[0])
  return group.lines.map((_, index) => (same ? start : start + index))
}

interface Attempt {
  /** Lines whose indentation and surroundings are written anew. */
  readonly restyled: ReadonlySet<Line>
  readonly least: ReadonlyMap<Line, Effort>
}

/** The lines that hang together with this one through their indentation. */
function runAround(lines: readonly Line[], index: number): readonly Line[] {
  const nested = (line: Line | undefined): boolean => line !== undefined && (line.list !== null || line.quote)
  let from = index
  let to = index + 1
  if (nested(lines[index])) {
    while (nested(lines[from - 1])) from -= 1
    while (nested(lines[to])) to += 1
  }
  return lines.slice(from, to)
}

/** A heading over a row of dashes can have several rows itself, one after `#` cannot. */
const underline = (line: Line): string => {
  const tail = keptStyle(line)?.tail.trimEnd() ?? ''
  return line.kind === 'heading' && tail.startsWith('\n') && !line.quote ? tail : ''
}

const DASHES = { left: ':---', center: ':---:', right: '---:' } as const

function assemble(doc: Doc, lines: readonly Line[], { restyled, least }: Attempt): string {
  const groups = groupsOf(lines)
  const numbers = new Map<Line, number>()
  for (const group of new Set(groups.values())) {
    if (group.ordered) numbersOf(group, lines).forEach((number, index) => numbers.set(group.lines[index]!, number))
  }

  const effort = (line: Line): Effort => Math.max(least.get(line) ?? 0, effortFor(line, doc.definitions)) as Effort
  /** How deep the content of the entry at each level begins. */
  const widths: number[] = []

  const prefixFor = (line: Line): string => {
    let prefix = line.quote ? '> ' : ''
    if (line.list) prefix += ' '.repeat(widths[line.list.level - (line.list.more ? 1 : 2)] ?? 0)
    const group = groups.get(line)
    if (group) {
      const style = group.lines.map(keptStyle).find(Boolean)
      const space = BULLET.exec(style?.prefixes[0] ?? '')?.[4] || ' '
      prefix += (group.ordered ? `${numbers.get(line)}${group.char ?? '.'}` : (group.char ?? '-')) + space
    }
    return line.kind === 'heading' && !underline(line) ? `${prefix}${'#'.repeat(line.depth)} ` : prefix
  }

  const writeOne = (line: Line): string => {
    const kept = restyled.has(line) ? null : keptStyle(line)
    let prefix = kept ? kept.prefixes[0]! : prefixFor(line)
    const number = numbers.get(line)
    if (kept && number !== undefined) prefix = prefix.replace(/\d+(?=[.)][ \t]*$)/, (old) => (Number(old) === number ? old : String(number)))

    if (groups.has(line)) {
      const quote = line.quote ? (/^[ \t]*>[ \t]?/.exec(prefix)?.[0].length ?? 0) : 0
      widths[line.list!.level - 1] = prefix.length - quote + (/[ \t]$/.test(prefix) ? 0 : 1)
    }

    const untouched = isUntouched(line)
    if (kept && untouched && !least.has(line)) return prefix + line.source!.raw.slice(kept.prefixes[0]!.length)
    return writeLine(line, untouched && !least.has(line) ? 0 : effort(line), {
      prefixes: [prefix, ...(kept?.prefixes.slice(1) ?? [])],
      tail: kept?.tail ?? underline(line),
    })
  }

  let out = doc.start
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!
    let last = line

    if (line.cell) {
      const { table, row, source } = line.cell
      const cells = [line]
      while (lines[index + 1]?.cell?.table.id === table.id && lines[index + 1]!.cell!.row === row) {
        index += 1
        cells.push(lines[index]!)
      }
      last = cells.at(-1)!
      const tidy = restyled.has(line)
      out += !tidy && rowUntouched(cells) ? source!.raw : writeRow(cells, cells.map(effort), tidy)
      if (row === 0) {
        const own = !tidy && table.source?.align === table.align ? table.source.delimiter : null
        out += `\n${own ?? `| ${table.align.map((align) => (align ? DASHES[align] : '---')).join(' | ')} |`}`
      }
    } else {
      const shown = line.kind === 'block' && restyled.has(line) ? fenced(line.markdown) : line.markdown
      out += line.kind === 'rule' || line.kind === 'block' ? shown : writeOne(line)
    }

    const next = lines[index + 1]
    if (!next) break
    const kept = follows(last, next) && !(restyled.has(last) && restyled.has(next))
    out += kept ? last.gap : gapBetween(last, next, groups)
  }

  return out + doc.end
}

function gapBetween(a: Line, b: Line, groups: ReadonlyMap<Line, Group>): string {
  if (a.cell && b.cell && a.cell.table.id === b.cell.table.id) return '\n'
  const newList = groups.get(b)?.lines[0] === b && b.list!.level <= (a.list?.level ?? 0)
  if (a.list && b.list && a.quote === b.quote && !b.list.more && !newList && !(a.loose && b.loose)) return '\n'
  return a.quote && b.quote ? '\n>\n' : '\n\n'
}

export interface Written {
  readonly markdown: string
  /** The same lines, with what follows from the source brought up to date. */
  readonly doc: Doc
  /** False if the text could not be written so that it reads back the same. */
  readonly faithful: boolean
}

/**
 * Writes the text and reads it back. The file may only ever say what the
 * editor shows, so an attempt counts when the reader agrees, not before.
 */
export function serialise(doc: Doc): Written {
  const lines = written(doc.lines)
  if (lines.length === 0) return { markdown: '', doc, faithful: true }

  const restyled = new Set<Line>()
  const least = new Map<Line, Effort>()
  let markdown = ''

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    markdown = assemble(doc, lines, { restyled, least })
    const read = parseDoc(markdown)
    const found = read ? match(lines, read.lines) : { wrong: 0 }
    if ('pairs' in found) {
      return { markdown, faithful: true, doc: { ...doc, lines: doc.lines.map((line) => updated(line, found.pairs.get(line.id))) } }
    }

    // Only what read back wrong gets rewritten, with the lines it hangs
    // together with. Everything else keeps its source.
    const at = found.wrong
    const before = [...runAround(lines, Math.max(0, at - 1)), ...runAround(lines, at)]
    // An entry that was empty may take in what used to stand apart below it.
    const after = at + 1 < lines.length ? runAround(lines, at + 1) : []
    const more = [before, after].find((group) => group.some((line) => !restyled.has(line)))
    if (more) {
      for (const line of more) restyled.add(line)
      continue
    }
    for (const line of new Set([lines[at]!, lines[Math.max(0, at - 1)]!])) {
      least.set(line, Math.min(5, Math.max(1, (least.get(line) ?? 0) + 1)) as Effort)
    }
  }

  // Not known to happen. If it does, the editor goes on with what was written.
  return { markdown, doc: parseDoc(markdown) ?? doc, faithful: false }
}

const MAX_ROUNDS = 24

/** Takes over what only the finished source can tell. */
function updated(line: Line, read: Line | undefined): Line {
  if (!read) return line
  const { loose, startsList, startsQuote, number } = read
  const same =
    loose === line.loose && startsList === line.startsList && startsQuote === line.startsQuote && number === line.number
  return same ? line : { ...line, loose, startsList, startsQuote, number }
}
