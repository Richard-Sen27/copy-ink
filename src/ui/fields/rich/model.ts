/**
 * A text as the editor sees it: a flat run of lines, each a paragraph, a
 * heading, a list entry or a table cell. Flat, because that is how people
 * think of it, and because Enter and Backspace only ever deal with neighbours.
 *
 * Nothing here is mutated. A line that is still the same object as when it was
 * parsed is untouched, and gets its exact source back.
 */
export type MarkType = 'bold' | 'italic' | 'code' | 'link' | 'plain'

export interface Mark {
  /** `plain` is source the site shows no formatting for, such as `~~`. */
  readonly type: MarkType
  readonly href?: string
  readonly title?: string
  /** The delimiters it was written with. Absent on a new one. */
  readonly open?: string
  readonly close?: string
}

/** One UTF-16 unit, so that offsets here and in the DOM are the same number. */
export interface Cell {
  readonly char: string
  readonly marks: readonly Mark[]
  /** How the source spells it, e.g. `\*` or `&amp;`. Absent when typed. */
  readonly raw?: string
  /** What the site shows for something that cannot be edited here. */
  readonly shows?: string
}

/** A line break in the source that is a space on the page. */
export const SOFT = '\n'
/** A line break inside a paragraph. */
export const BREAK = '\u2028'
/** Something protected in the middle of a sentence. */
export const OBJECT = '\ufffc'

export interface ListPlace {
  readonly ordered: boolean
  /** 1 for the outermost list. */
  readonly level: number
  /** A further paragraph of the entry above, without a bullet of its own. */
  readonly more: boolean
}

export interface TableInfo {
  readonly id: number
  readonly align: ReadonlyArray<'left' | 'center' | 'right' | null>
  /** The line of dashes, valid for as long as `align` is. */
  readonly source?: { readonly delimiter: string; readonly align: TableInfo['align'] }
}

export interface RowSource {
  readonly raw: string
  readonly cells: ReadonlyArray<readonly Cell[]>
  /** Everything around the cells: pipes and padding, one more than cells. */
  readonly between: readonly string[]
}

export interface CellPlace {
  readonly table: TableInfo
  /** 0 is the heading row. */
  readonly row: number
  readonly column: number
  readonly source?: RowSource
}

export interface LineSource {
  readonly raw: string
  readonly line: Omit<Line, 'source'>
  /** What stands before each of its rows in the file: indentation, `>`, a bullet. */
  readonly prefixes: readonly string[]
  /** Closing `##`, or the underline of a heading. */
  readonly tail: string
  /** For entries of a numbered list. */
  readonly number: number | null
  readonly listStart: number | null
  readonly firstInList: boolean
}

export interface Line {
  readonly id: number
  /** `block` is protected: shown as the site renders it, kept as it is. */
  readonly kind: 'paragraph' | 'heading' | 'cell' | 'rule' | 'block'
  readonly text: readonly Cell[]
  readonly depth: number
  readonly quote: boolean
  readonly list: ListPlace | null
  readonly cell: CellPlace | null
  /** The Markdown of a `block` or `rule`. */
  readonly markdown: string
  readonly source: LineSource | null
  /** What separated it from the line with the id `gapTo`. */
  readonly gap: string
  readonly gapTo: number | null
  /** How the site renders its list. Follows from the source, so it is read back from it. */
  readonly loose: boolean
  readonly startsList: boolean
  readonly startsQuote: boolean
  readonly number: number | null
}

export interface Doc {
  readonly lines: readonly Line[]
  /** Blank lines before the first and after the last line. */
  readonly start: string
  readonly end: string
  /** `[name]: address` lines, which other lines refer to. */
  readonly definitions: string
}

let lastId = 0
export const newId = (): number => (lastId += 1)

export function makeLine(parts: Partial<Line> = {}): Line {
  return {
    kind: 'paragraph',
    text: [],
    depth: 0,
    quote: false,
    list: null,
    cell: null,
    markdown: '',
    source: null,
    gap: '',
    gapTo: null,
    loose: false,
    startsList: false,
    startsQuote: false,
    number: null,
    ...parts,
    id: parts.id ?? newId(),
  }
}

/** Can hold a cursor, unlike a rule or a protected block. */
export function isText(line: Line): boolean
export function isText(line: Line | undefined): line is Line
export function isText(line: Line | undefined): boolean {
  return line !== undefined && line.kind !== 'rule' && line.kind !== 'block'
}

export const textOf = (cells: readonly Cell[]): string => cells.map((cell) => cell.char).join('')

export const plain = (text: string, marks: readonly Mark[] = []): Cell[] =>
  Array.from({ length: text.length }, (_, index) => ({ char: text[index]!, marks }))

/** An address without what would end it early in the file. */
export const cleanAddress = (href: string): string =>
  href.replace(/[\s()<>]/g, (char) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`)

export const isSpace = (char: string): boolean => char === ' ' || char === '\t' || char === SOFT

function sameCells(a: readonly Cell[], b: readonly Cell[]): boolean {
  return a === b || (a.length === b.length && a.every((cell, index) => cell === b[index]))
}

export function sameList(a: ListPlace | null, b: ListPlace | null): boolean {
  return a === b || (a !== null && b !== null && a.ordered === b.ordered && a.level === b.level && a.more === b.more)
}

/** Same kind of line in the same place, whatever it says. */
export function sameShape(a: Omit<Line, 'source'>, b: Omit<Line, 'source'>): boolean {
  return (
    a.kind === b.kind &&
    a.depth === b.depth &&
    a.quote === b.quote &&
    sameList(a.list, b.list) &&
    (a.cell === null) === (b.cell === null)
  )
}

export function isUntouched(line: Line): boolean {
  return line.source !== null && sameShape(line, line.source.line) && sameCells(line.text, line.source.line.text)
}

export const sameTexts = sameCells

// --- marks -------------------------------------------------------------------------

export interface Piece {
  readonly mark: Mark
  readonly start: number
  readonly end: number
  /** Position among the marks of its first character; ties nest by it. */
  readonly order: number
}

export interface PieceOptions {
  /** Leaves spaces out at both ends, since `**word **` is not bold. */
  readonly trim: 'none' | 'new' | 'all'
  /** Joins neighbours that were written as two. */
  readonly join: boolean
}

const PLACING: Readonly<Record<MarkType, number>> = { link: 0, plain: 0, bold: 1, italic: 1, code: 2 }

/**
 * The marks as ranges where any two are either apart or one inside the other,
 * outermost first. Links are never cut in two; everything else is where it has
 * to be, and code always, because nothing inside it would count as formatting.
 */
export function piecesOf(cells: readonly Cell[], options: PieceOptions): Piece[] {
  const found: Piece[] = []

  const trimmed = (piece: Piece): Piece => {
    let { start, end } = piece
    if (options.trim === 'all' || (options.trim === 'new' && piece.mark.open === undefined)) {
      while (start < end && /\s/.test(cells[start]!.char)) start += 1
      while (end > start && /\s/.test(cells[end - 1]!.char)) end -= 1
    }
    return { ...piece, start, end }
  }

  for (const type of ['link', 'plain', 'bold', 'italic', 'code'] as const) {
    let open: { mark: Mark; start: number; order: number } | null = null

    for (let index = 0; index <= cells.length; index += 1) {
      const cell = cells[index]
      // Neither a line break nor a tag is one inside code.
      const none = !cell || (type === 'code' && (cell.char === BREAK || cell.char === OBJECT))
      const marks = none ? [] : cell.marks
      const order = marks.findIndex((mark) => mark.type === type)
      const mark = marks[order]
      const goesOn: boolean =
        open !== null &&
        mark !== undefined &&
        (mark === open.mark ||
          (type !== 'link' && type !== 'plain' && (options.join || !mark.open || !open.mark.open)))
      if (goesOn) continue

      if (open) found.push({ ...open, end: index })
      open = mark ? { mark, start: index, order } : null
    }
  }

  const size = (piece: Piece): number => piece.end - piece.start
  const queue = found.sort((a, b) => PLACING[a.mark.type] - PLACING[b.mark.type] || size(b) - size(a))
  const placed: Piece[] = []

  while (queue.length > 0) {
    const piece = trimmed(queue.shift()!)
    if (size(piece) <= 0) continue
    const crossing = placed.find(
      (other) =>
        (other.start < piece.start && piece.start < other.end && other.end < piece.end) ||
        (piece.start < other.start && other.start < piece.end && piece.end < other.end) ||
        (piece.mark.type === 'code' && other.start >= piece.start && other.end <= piece.end && size(other) < size(piece)),
    )
    if (!crossing) {
      placed.push(piece)
      continue
    }
    const cut = crossing.start > piece.start ? crossing.start : crossing.end
    queue.unshift({ ...piece, end: cut }, { ...piece, start: cut })
  }

  const inner = (piece: Piece): number => (piece.mark.type === 'code' ? 1 : 0)
  return placed.sort((a, b) => a.start - b.start || size(b) - size(a) || inner(a) - inner(b) || a.order - b.order)
}
