import type { Token, Tokens } from 'marked'
import { decodeEntities, lexMarkdown, markdownToPlainText, sanitiseHref } from '../../../rich/markdown.js'
import {
  BREAK,
  makeLine,
  newId,
  OBJECT,
  SOFT,
  type Cell,
  type Doc,
  type Line,
  type ListPlace,
  type Mark,
  type RowSource,
  type TableInfo,
} from './model.js'
import { writeLine, writeRow } from './write.js'

/** Thrown for what the editor has no line for; the block it is in gets protected. */
class Unsupported extends Error {}

function insist(condition: unknown): asserts condition {
  if (!condition) throw new Unsupported()
}

// --- inside a sentence ------------------------------------------------------------------

const ENTITY = /&(?:#x?[0-9a-f]+|[a-z][a-z0-9]*);/gi

/** One cell per character shown, each knowing how it was spelled. */
function readText(raw: string, marks: readonly Mark[], out: Cell[], decode = true): void {
  const spell = (char: string, source: string): void => {
    for (let index = 0; index < char.length; index += 1) {
      out.push({ char: char[index]!, marks, raw: index === 0 ? source : '' })
    }
  }
  const literal = (text: string): void => {
    // Any run of blanks is one space on the page.
    for (const part of text.match(/[ \t]*\n[ \t]*|[ \t]+|[^ \t\n]/g) ?? []) {
      if (part.includes('\n')) spell(SOFT, part)
      else spell(/^[ \t]/.test(part) ? ' ' : part, part)
    }
  }

  let last = 0
  if (decode) {
    for (const match of raw.matchAll(ENTITY)) {
      const decoded = decodeEntities(match[0])
      if (decoded === match[0]) continue
      literal(raw.slice(last, match.index))
      spell(decoded, match[0])
      last = match.index + match[0].length
    }
  }
  literal(raw.slice(last))
}

function readInline(tokens: readonly Token[], marks: readonly Mark[], out: Cell[]): void {
  for (const token of tokens) {
    const { raw } = token
    const wrap = (mark: Omit<Mark, 'open' | 'close'>, at: number): void => {
      const { text, tokens: inner } = token as Tokens.Strong
      insist(inner && raw.startsWith(text, at) && inner.map((child) => child.raw).join('') === text)
      readInline(inner, [...marks, { ...mark, open: raw.slice(0, at), close: raw.slice(at + text.length) }], out)
    }
    const protect = (shows: string): void => void out.push({ char: OBJECT, marks, raw, shows })

    switch (token.type) {
      case 'text':
        if ((token as Tokens.Text).tokens?.length) readInline((token as Tokens.Text).tokens!, marks, out)
        else readText(raw, marks, out)
        break
      case 'escape':
        out.push({ char: (token as Tokens.Escape).text, marks, raw })
        break
      case 'strong':
        wrap({ type: 'bold' }, 2)
        break
      case 'em':
        wrap({ type: 'italic' }, 1)
        break
      case 'del':
        wrap({ type: 'plain' }, /^~+/.exec(raw)![0].length)
        break
      case 'br':
        out.push({ char: BREAK, marks, raw })
        break
      case 'codespan': {
        const fence = /^`+/.exec(raw)![0]
        const body = raw.slice(fence.length, -fence.length)
        const pad = body.length > (token as Tokens.Codespan).text.length ? body[0]! : ''
        readText(
          body.slice(pad.length, body.length - pad.length),
          [...marks, { type: 'code', open: fence + pad, close: pad + fence }],
          out,
          false,
        )
        break
      }
      case 'link': {
        const link = token as Tokens.Link
        const href = sanitiseHref(link.href)
        const at = raw.startsWith('[') ? 1 : raw.startsWith('<') ? 1 : 0
        // The site drops an address like `javascript:`, and so does this.
        wrap(href ? { type: 'link', href, ...(link.title ? { title: link.title } : {}) } : { type: 'plain' }, at)
        break
      }
      default:
        protect(markdownToPlainText(raw))
    }
  }
}

// --- line by line -------------------------------------------------------------------------

/** Part of the text with its containers' indentation and `>` taken off. */
interface Region {
  readonly text: string
  /** Where its first line is in the whole text. */
  readonly at: number
}

interface Found {
  readonly line: Line
  readonly from: number
  readonly to: number
}

interface Context {
  readonly rows: readonly string[]
  readonly found: Found[]
}

const PREFIX = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]*)?$/

/** Calls back with each token's own region. Blocks always begin on a new line. */
function eachBlock(tokens: readonly Token[], region: Region, visit: (token: Token, own: Region) => void): void {
  const joined = tokens.map((token) => token.raw).join('')
  // A list leaves the line break after it to nobody.
  insist(region.text.startsWith(joined) && region.text.slice(joined.length).trim() === '')
  let offset = 0
  for (const token of tokens) {
    if (token.type !== 'space') {
      insist(offset === 0 || region.text[offset - 1] === '\n')
      visit(token, { text: token.raw, at: region.at + region.text.slice(0, offset).split('\n').length - 1 })
    }
    offset += token.raw.length
  }
}

const rowsOf = (raw: string): string[] => raw.replace(/\n(?:[ \t]*\n)*[ \t]*$/, '').split('\n')

function readTextLine(
  context: Context,
  token: Token,
  region: Region,
  parts: Partial<Line>,
  numbers: { number: number | null; listStart: number | null; firstInList: boolean },
  bullet?: number,
): void {
  const { text, tokens = [] } = token as Tokens.Paragraph
  const inner = rowsOf(region.text)
  const content = text.trimEnd().split('\n')
  const from = bullet ?? region.at
  const to = region.at + inner.length

  let tail = ''
  const prefixes: string[] = []
  inner.forEach((row, index) => {
    const own = context.rows[region.at + index]!
    // Blanks at the end may have been dropped on the way here.
    const container = own.endsWith(row) ? own.length - row.length : own.trimEnd().length - row.length
    insist(own.startsWith(row, container) && PREFIX.test(own.slice(0, container)))
    if (index >= content.length) {
      // The dashes below a heading.
      tail += `\n${own}`
      return
    }
    const shown = content[index]!
    const lead = row.indexOf(shown)
    insist(lead >= 0 && (index === 0 || row.slice(0, lead).trim() === ''))
    prefixes.push(own.slice(0, container + lead))
    const rest = own.slice(container + lead + shown.length)
    insist(rest === '' || index === content.length - 1)
    tail = rest
  })

  const cells: Cell[] = []
  readInline(tokens, [], cells)
  // Blanks at the very end are not shown.
  while (cells.length > 0 && isBlank(cells.at(-1)!)) cells.pop()

  finish(context, from, to, {
    ...parts,
    text: cells,
  }, {
    prefixes,
    tail,
    ...numbers,
  })
}

const isBlank = (cell: Cell): boolean => /^[ \t\n]*$/.test(cell.raw!) && cell.raw !== ''

function finish(
  context: Context,
  from: number,
  to: number,
  parts: Partial<Line>,
  source: { prefixes: readonly string[]; tail: string; number: number | null; listStart: number | null; firstInList: boolean },
): void {
  const line = makeLine(parts)
  const raw = context.rows.slice(from, to).join('\n')
  const complete: Line = { ...line, source: { ...source, raw, line } }
  // The proof that a change to this line will not disturb the rest of it.
  insist(writeLine(complete) === raw)
  context.found.push({ line: complete, from, to })
}

function readList(context: Context, list: Tokens.List, region: Region, quote: boolean, level: number): void {
  insist(level <= 6)
  let first = true

  eachBlock(list.items as unknown as Token[], region, (token, own) => {
    const item = token as unknown as Tokens.ListItem
    insist(!item.task)
    const row = context.rows[own.at]!
    const inner: Region = { text: item.text, at: own.at }
    const place: ListPlace = { ordered: list.ordered, level, more: false }
    const marker = /^[ \t>]*(?:[-*+]|(\d{1,9})[.)])/.exec(row)
    insist(marker)
    const number = list.ordered ? Number(marker[1]) : null
    const numbers = { number, listStart: list.ordered ? Number(list.start) : null, firstInList: first }
    const looks = { quote, loose: list.loose, startsList: first, number }
    first = false

    let started = false
    const start = (): void => {
      if (started) return
      started = true
      // An entry with nothing next to its bullet.
      insist(PREFIX.test(row))
      finish(context, own.at, own.at + 1, { ...looks, list: place }, { prefixes: [row], tail: '', ...numbers })
    }

    eachBlock(item.tokens, inner, (child, region) => {
      if (child.type === 'list') {
        start()
        readList(context, child as Tokens.List, region, quote, level + 1)
        return
      }
      insist(child.type === 'text' || child.type === 'paragraph')
      if (started) {
        // The site runs two bare texts together, which two lines would not.
        insist(child.type === 'paragraph')
        readTextLine(context, child, region, { ...looks, startsList: false, list: { ...place, more: true } }, { ...numbers, number: null, firstInList: false })
      } else {
        insist(region.at === own.at)
        started = true
        readTextLine(context, child, region, { ...looks, list: place }, numbers)
      }
    })
    start()
  })
}

/** The cells of one row and all that is around them. */
export function splitRow(row: string): { texts: string[]; between: string[] } {
  const parts: string[] = ['']
  for (let index = 0; index < row.length; index += 1) {
    const char = row[index]!
    if (char === '\\') parts[parts.length - 1] += char + (row[(index += 1)] ?? '')
    else if (char === '|') parts.push('')
    else parts[parts.length - 1] += char
  }

  const texts: string[] = []
  const between = ['']
  parts.forEach((part, index) => {
    const edge = (index === 0 || index === parts.length - 1) && part.trim() === ''
    if (index > 0) between[between.length - 1] += '|'
    if (edge) {
      between[between.length - 1] += part
      return
    }
    const text = part.trim()
    const lead = text === '' ? part : part.slice(0, part.indexOf(text))
    between[between.length - 1] += lead
    texts.push(text)
    between.push(part.slice(lead.length + text.length))
  })
  return { texts, between }
}

function readTable(context: Context, token: Tokens.Table, region: Region): void {
  const rows = rowsOf(region.text)
  insist(rows.length === token.rows.length + 2)
  const table: TableInfo = { id: newId(), align: token.align, source: { delimiter: rows[1]!, align: token.align } }

  ;[token.header, ...token.rows].forEach((cells, row) => {
    const at = row === 0 ? 0 : row + 1
    const { texts, between } = splitRow(rows[at]!)
    insist(texts.length === cells.length)

    const read = cells.map((cell, column) => {
      insist(texts[column]!.replace(/\\\|/g, '|') === cell.text)
      const out: Cell[] = []
      readInline(cell.tokens, [], out)
      return out
    })
    const source: RowSource = { raw: rows[at]!, cells: read, between }
    const lines = read.map((text, column) => {
      const line = makeLine({ kind: 'cell', text, cell: { table, row, column, source } })
      return { ...line, source: { raw: '', line, prefixes: [], tail: '', number: null, listStart: null, firstInList: false } }
    })
    insist(writeRow(lines) === rows[at])
    for (const line of lines) context.found.push({ line, from: region.at + at, to: region.at + at + (row === 0 ? 2 : 1) })
  })
}

const NO_NUMBERS = { number: null, listStart: null, firstInList: false }

function readBlock(context: Context, token: Token, region: Region, quote: boolean): void {
  switch (token.type) {
    case 'paragraph':
      return readTextLine(context, token, region, { quote }, NO_NUMBERS)
    case 'heading':
      return readTextLine(context, token, region, { kind: 'heading', depth: (token as Tokens.Heading).depth, quote }, NO_NUMBERS)
    case 'list':
      return readList(context, token as Tokens.List, region, quote, 1)
    case 'table':
      insist(!quote)
      return readTable(context, token as Tokens.Table, region)
    case 'blockquote': {
      insist(!quote)
      const first = context.found.length
      eachBlock((token as Tokens.Blockquote).tokens, { text: (token as Tokens.Blockquote).text, at: region.at }, (child, own) =>
        readBlock(context, child, own, true),
      )
      // A quote around nothing the editor could put a cursor in.
      insist(context.found.length > first)
      const found = context.found[first]!
      context.found[first] = { ...found, line: { ...found.line, startsQuote: true } }
      return
    }
    default:
      throw new Unsupported()
  }
}

/**
 * Null when the text does not come apart into lines at all. Everything the
 * editor cannot show faithfully becomes a protected block, never a guess.
 * Expects `\n` line endings.
 */
export function parseDoc(source: string): Doc | null {
  const rows = source.split('\n')
  const context: Context = { rows, found: [] }
  const definitions: string[] = []

  try {
    eachBlock(lexMarkdown(source), { text: source, at: 0 }, (token, region) => {
      const before = context.found.length
      if (token.type === 'def') definitions.push(token.raw.trim())
      try {
        readBlock(context, token, region, false)
      } catch (problem) {
        if (!(problem instanceof Unsupported)) throw problem
        context.found.length = before
        const to = region.at + rowsOf(region.text).length
        const markdown = rows.slice(region.at, to).join('\n')
        const line = makeLine({ kind: token.type === 'hr' ? 'rule' : 'block', markdown })
        context.found.push({
          line: { ...line, source: { raw: markdown, line, prefixes: [], tail: '', ...NO_NUMBERS } },
          from: region.at,
          to,
        })
      }
    })
  } catch (problem) {
    if (problem instanceof Unsupported) return null
    throw problem
  }

  const { found } = context
  const between = (from: number, to: number): string => rows.slice(from, to).map((row) => `${row}\n`).join('')

  const lines = found.map(({ line, to }, index): Line => {
    const next = found[index + 1]
    if (!next) return line
    return { ...line, gap: next.from < to ? '' : `\n${between(to, next.from)}`, gapTo: next.line.id }
  })

  const last = found.at(-1)
  return {
    lines,
    start: last ? between(0, found[0]!.from) : source,
    end: last && last.to < rows.length ? `\n${rows.slice(last.to).join('\n')}` : '',
    definitions: definitions.join('\n'),
  }
}
