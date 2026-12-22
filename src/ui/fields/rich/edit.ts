import {
  BREAK,
  cleanAddress,
  isSpace,
  isText,
  makeLine,
  newId,
  OBJECT,
  plain,
  SOFT,
  textOf,
  type Cell,
  type Doc,
  type Line,
  type ListPlace,
  type Mark,
  type MarkType,
  type TableInfo,
} from './model.js'
import { settleList } from './serialise.js'

/** Between two characters of a line, or on a line that has none. */
export interface Point {
  readonly line: number
  readonly at: number
}

export interface Range {
  readonly anchor: Point
  readonly head: Point
}

export interface State {
  readonly doc: Doc
  readonly range: Range
  /** Formatting for the next character, when it differs from its neighbour's. */
  readonly typing: readonly Mark[] | null
}

export type BlockCommand = 'heading' | 'subheading' | 'bullets' | 'numbers' | 'quote'
export type TableCommand = 'rowBelow' | 'columnAfter' | 'removeRow' | 'removeColumn' | 'removeTable'

export const caret = (line: number, at: number): Range => ({ anchor: { line, at }, head: { line, at } })

export const isCollapsed = ({ anchor, head }: Range): boolean => anchor.line === head.line && anchor.at === head.at

export function edgesOf({ anchor, head }: Range): { from: Point; to: Point } {
  const forwards = anchor.line < head.line || (anchor.line === head.line && anchor.at <= head.at)
  return forwards ? { from: anchor, to: head } : { from: head, to: anchor }
}

/**
 * Keeps the rules any edit could have broken: there is a line to write in, also
 * after a table or picture at the end, and no entry hangs below nothing.
 */
function withLines(state: State, lines: readonly Line[], range: Range = state.range): State {
  const next: Line[] = []
  for (const line of lines) next.push(settleList(line, next.at(-1)))
  const last = next.at(-1)
  if (!last || !isText(last) || last.cell) next.push(makeLine())

  const clamp = ({ line, at }: Point): Point => {
    const index = Math.max(0, Math.min(line, next.length - 1))
    return { line: index, at: Math.max(0, Math.min(at, next[index]!.text.length)) }
  }
  return {
    doc: { ...state.doc, lines: next },
    range: { anchor: clamp(range.anchor), head: clamp(range.head) },
    typing: null,
  }
}

export function openState(doc: Doc): State {
  const state: State = { doc, range: caret(0, 0), typing: null }
  return withLines(state, doc.lines)
}

const replaceLine = (lines: readonly Line[], index: number, ...by: Line[]): Line[] => [
  ...lines.slice(0, index),
  ...by,
  ...lines.slice(index + 1),
]

/** Headings and table cells are one row in the file. */
function fit(line: Line): Line {
  if ((line.kind !== 'heading' && line.kind !== 'cell') || !line.text.some((cell) => cell.char === BREAK)) return line
  return { ...line, text: line.text.map((cell) => (cell.char === BREAK ? { char: ' ', marks: cell.marks } : cell)) }
}

const asParagraph = (line: Line): Line =>
  line.kind === 'paragraph' && !line.list && !line.quote ? line : { ...line, kind: 'paragraph', depth: 0, list: null, quote: false }

// --- typing ------------------------------------------------------------------------------------

/** What a character typed here looks like. A link ends where its text does. */
export function marksAt(line: Line, at: number): readonly Mark[] {
  const left = line.text[at - 1]?.marks
  const right = line.text[at]?.marks ?? []
  const both = left ?? right
  return both.filter((mark) => (mark.type !== 'link' && mark.type !== 'plain') || (left?.includes(mark) && right.includes(mark)))
}

export function typingMarks(state: State): readonly Mark[] {
  const { from } = edgesOf(state.range)
  return state.typing ?? marksAt(state.doc.lines[from.line]!, from.at)
}

export function insertText(state: State, text: string, marks?: readonly Mark[]): State {
  const cleared = deleteSelection(state)
  const { line: index, at } = cleared.range.head
  const line = cleared.doc.lines[index]!
  if (!isText(line)) return state

  const oneRow = line.kind === 'heading' || line.kind === 'cell'
  const clean = text.replace(/\r\n?|\n/g, oneRow ? ' ' : BREAK).replaceAll(OBJECT, '')
  const cells = plain(clean, marks ?? state.typing ?? marksAt(line, at))
  const next = { ...line, text: [...line.text.slice(0, at), ...cells, ...line.text.slice(at)] }
  return withLines(cleared, replaceLine(cleared.doc.lines, index, next), caret(index, at + cells.length))
}

/** Puts a line's text to what the browser made of it, e.g. after an input method is done. */
export function replaceText(state: State, index: number, text: string, at: number): State {
  const line = state.doc.lines[index]!
  // A soft break looks like a space there, so it must not count as a change.
  const old = textOf(line.text).replaceAll(SOFT, ' ')
  let tail = 0
  const after = text.length - at
  while (tail < after && tail < old.length && old.at(-1 - tail) === text.at(-1 - tail)) tail += 1
  let head = 0
  const room = Math.min(old.length, text.length) - tail
  while (head < room && old[head] === text[head]) head += 1

  const added = plain(text.slice(head, text.length - tail), state.typing ?? marksAt(line, head))
  const cells = [...line.text.slice(0, head), ...added, ...line.text.slice(line.text.length - tail)]
  return withLines(state, replaceLine(state.doc.lines, index, { ...line, text: cells }), caret(index, at))
}

// --- deleting -----------------------------------------------------------------------------------

export function deleteRange(state: State, from: Point, to: Point): State {
  const { lines } = state.doc
  const first = lines[from.line]!
  const last = lines[to.line]!

  if (from.line === to.line) {
    if (!isText(first)) return removeLine(state, from.line)
    const text = [...first.text.slice(0, from.at), ...first.text.slice(to.at)]
    return withLines(state, replaceLine(lines, from.line, { ...first, text }), caret(from.line, from.at))
  }

  const out: Line[] = []
  /** Tables lose their contents, not their cells, unless they are selected whole. */
  const partOf = (line: Line): boolean =>
    line.cell !== null && [first, last].some((edge) => edge.cell?.table.id === line.cell!.table.id)

  const joins = isText(first) && isText(last) && !first.cell && !last.cell
  lines.forEach((line, index) => {
    if (index < from.line || index > to.line) out.push(line)
    else if (index === from.line) {
      if (joins) {
        const text = [...first.text.slice(0, from.at), ...last.text.slice(to.at)]
        // An empty line has no say in what the rest becomes.
        const shape = first.text.length === 0 ? last : first
        out.push(fit({ ...shape, id: first.id, text, gap: last.gap, gapTo: last.gapTo }))
      } else if (isText(line)) out.push({ ...line, text: line.text.slice(0, from.at) })
    } else if (index === to.line) {
      if (!joins && isText(line)) out.push({ ...line, text: line.text.slice(to.at) })
    } else if (partOf(line)) out.push(line.text.length > 0 ? { ...line, text: [] } : line)
  })

  // A protected block at the start is gone, and what follows took its place.
  return withLines(state, out, caret(from.line, isText(first) ? from.at : 0))
}

export function deleteSelection(state: State): State {
  if (isCollapsed(state.range)) return state
  const { from, to } = edgesOf(state.range)
  return { ...deleteRange(state, from, to), typing: null }
}

export function removeLine(state: State, index: number): State {
  const lines = state.doc.lines.filter((_, at) => at !== index)
  const above = lines[index - 1]
  const at = isText(above) && !above.cell ? caret(index - 1, above.text.length) : caret(index, 0)
  return withLines(state, lines, at)
}

/** Backspace with the cursor at the very start of a line. */
export function joinBackward(state: State): State {
  const { line: index } = state.range.head
  const { lines } = state.doc
  const line = lines[index]!
  const above = lines[index - 1]

  if (line.cell) return state
  if (line.list) return outdent(state, index)
  if (line.quote && !above?.quote) {
    return withLines(state, replaceLine(lines, index, { ...line, quote: false }), caret(index, 0))
  }
  if (!above) return line.kind === 'heading' ? withLines(state, replaceLine(lines, index, asParagraph(line))) : state

  if (!isText(above)) {
    if (line.text.length === 0 && index < lines.length - 1) return removeLine(state, index)
    // Selected first. A second press deletes it.
    return { ...state, range: caret(index - 1, 0), typing: null }
  }
  if (above.cell) {
    const next = line.text.length === 0 && index < lines.length - 1 ? withLines(state, replaceLine(lines, index)) : state
    return { ...next, range: caret(index - 1, above.text.length), typing: null }
  }
  return deleteRange(state, { line: index - 1, at: above.text.length }, { line: index, at: 0 })
}

/** Delete with the cursor at the very end of a line. */
export function joinForward(state: State): State {
  const { line: index } = state.range.head
  const line = state.doc.lines[index]!
  const below = state.doc.lines[index + 1]
  if (line.cell || !below) return state

  if (!isText(below) || below.cell) {
    if (line.text.length === 0) return withLines(state, replaceLine(state.doc.lines, index), caret(index, 0))
    return { ...state, range: caret(index + 1, 0), typing: null }
  }
  return deleteRange(state, { line: index, at: line.text.length }, { line: index + 1, at: 0 })
}

// --- Enter ----------------------------------------------------------------------------------------

export function splitLine(state: State): State {
  const cleared = deleteSelection(state)
  const { lines } = cleared.doc
  const { line: index, at } = cleared.range.head
  const line = lines[index]!

  if (!isText(line)) return withLines(cleared, [...lines.slice(0, index + 1), makeLine(), ...lines.slice(index + 1)], caret(index + 1, 0))
  if (line.cell) return leaveCell(cleared, index)

  if (line.text.length === 0) {
    if (line.list) return outdent(cleared, index)
    if (line.quote) return withLines(cleared, replaceLine(lines, index, { ...line, quote: false }))
  }
  if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(textOf(line.text)) && line.kind === 'paragraph' && !line.list && !line.quote) {
    const rule = makeLine({ kind: 'rule', markdown: '---' })
    return withLines(cleared, replaceLine(lines, index, rule, makeLine()), caret(index + 1, 0))
  }

  // At the start of a heading, the new line goes above it and the heading stays one.
  if (at === 0 && line.text.length > 0 && line.kind === 'heading') {
    return withLines(cleared, replaceLine(lines, index, makeLine({ quote: line.quote }), line), caret(index + 1, 0))
  }

  const after = line.kind === 'heading' && at === line.text.length
  const second = makeLine({
    kind: after ? 'paragraph' : line.kind,
    depth: after ? 0 : line.depth,
    quote: line.quote,
    list: line.list && { ...line.list, more: false },
    loose: line.loose,
    text: line.text.slice(at),
    gap: line.gap,
    gapTo: line.gapTo,
  })
  const first = { ...line, text: line.text.slice(0, at), gap: '', gapTo: null }
  const next = withLines(cleared, replaceLine(lines, index, first, second), caret(index + 1, 0))
  return after ? next : { ...next, typing: state.typing }
}

export function breakLine(state: State): State {
  const line = state.doc.lines[edgesOf(state.range).from.line]!
  if (line.kind === 'heading' || line.kind === 'cell') return state
  const next = insertText(state, '\n')
  // Blanks around a line break are not shown.
  const { line: index, at } = next.range.head
  const { text } = next.doc.lines[index]!
  if (next === state || at === 0) return next
  let from = at - 1
  let to = at
  while (from > 0 && isSpace(text[from - 1]!.char)) from -= 1
  while (to < text.length && isSpace(text[to]!.char)) to += 1
  const cells = [...text.slice(0, from), text[at - 1]!, ...text.slice(to)]
  return withLines(next, replaceLine(next.doc.lines, index, { ...next.doc.lines[index]!, text: cells }), caret(index, from + 1))
}

function leaveCell(state: State, index: number): State {
  const { lines } = state.doc
  const { table, row, column } = lines[index]!.cell!
  // The only way to write something above a table that comes first.
  if (index === 0 && state.range.head.at === 0) return withLines(state, [makeLine(), ...lines], caret(0, 0))

  const below = lines.findIndex((line) => line.cell?.table.id === table.id && line.cell.row === row + 1 && line.cell.column === column)
  if (below !== -1) return { ...state, range: caret(below, lines[below]!.text.length), typing: null }

  let end = index
  while (lines[end]?.cell?.table.id === table.id) end += 1
  const next = lines[end]
  if (isText(next) && !next.cell && next.text.length === 0) return { ...state, range: caret(end, 0), typing: null }
  return withLines(state, [...lines.slice(0, end), makeLine(), ...lines.slice(end)], caret(end, 0))
}

// --- formatting --------------------------------------------------------------------------------------

/** The selected part of each line that has one. */
function* parts(state: State): Generator<{ index: number; from: number; to: number }> {
  const { from, to } = edgesOf(state.range)
  for (let index = from.line; index <= to.line; index += 1) {
    const line = state.doc.lines[index]!
    if (!isText(line)) continue
    yield { index, from: index === from.line ? from.at : 0, to: index === to.line ? to.at : line.text.length }
  }
}

function isMarked(state: State, type: MarkType): boolean {
  let any = false
  for (const { index, from, to } of parts(state)) {
    for (const cell of state.doc.lines[index]!.text.slice(from, to)) {
      if (isSpace(cell.char) || cell.char === BREAK) continue
      if (!cell.marks.some((mark) => mark.type === type)) return false
      any = true
    }
  }
  return any
}

function markCells(cells: readonly Cell[], change: (cell: Cell) => readonly Mark[]): Cell[] {
  return cells.map((cell) => {
    const marks = change(cell)
    const inCode = (list: readonly Mark[]): boolean => list.some((mark) => mark.type === 'code')
    // What needs a backslash differs inside code, so it is spelled anew.
    const { raw, ...rest } = cell
    return raw !== undefined && (cell.char === OBJECT || inCode(marks) === inCode(cell.marks)) ? { ...rest, raw, marks } : { ...rest, marks }
  })
}

export function toggleMark(state: State, type: 'bold' | 'italic' | 'code'): State {
  if (isCollapsed(state.range)) {
    const now = typingMarks(state)
    const on = now.some((mark) => mark.type === type)
    return { ...state, typing: on ? now.filter((mark) => mark.type !== type) : [...now, { type }] }
  }

  const on = isMarked(state, type)
  const added: Mark = { type }
  const lines = [...state.doc.lines]
  for (const part of parts(state)) {
    const { index } = part
    const line = lines[index]!
    let { from, to } = part
    // Blanks selected along with the words cannot begin or end a format in the file.
    if (!on) {
      while (from < to && isSpace(line.text[from]!.char)) from += 1
      while (to > from && isSpace(line.text[to - 1]!.char)) to -= 1
    }
    const middle = markCells(line.text.slice(from, to), (cell) => {
      const others = cell.marks.filter((mark) => mark.type !== type)
      // A line break or a tag would be shown as text inside code.
      return on || (type === 'code' && (cell.char === OBJECT || cell.char === BREAK)) ? others : [...others, added]
    })
    lines[index] = { ...line, text: [...line.text.slice(0, from), ...middle, ...line.text.slice(to)] }
  }
  return withLines(state, lines)
}

export interface LinkSpot {
  readonly line: number
  readonly from: number
  readonly to: number
  readonly text: string
  readonly href: string
  readonly existing: boolean
}

/** The link at the cursor, the selected words, or the word the cursor is in. */
export function linkSpot(state: State): LinkSpot {
  const { from, to } = edgesOf(state.range)
  const { text } = state.doc.lines[from.line]!
  const end = to.line === from.line ? to.at : text.length
  const linkOf = (index: number): Mark | undefined => text[index]?.marks.find((mark) => mark.type === 'link')
  const mark = linkOf(from.at) ?? (isCollapsed(state.range) ? linkOf(from.at - 1) : undefined)

  let start = from.at
  let stop = end
  const grow = (belongs: (index: number) => boolean): void => {
    while (start > 0 && belongs(start - 1)) start -= 1
    while (stop < text.length && belongs(stop)) stop += 1
  }

  if (mark) grow((index) => linkOf(index) === mark)
  else if (start === stop) grow((index) => /[\p{L}\p{N}_'’-]/u.test(text[index]!.char))
  else {
    while (start < stop && /\s/.test(text[start]!.char)) start += 1
    while (stop > start && /\s/.test(text[stop - 1]!.char)) stop -= 1
  }
  return {
    line: from.line,
    from: start,
    to: stop,
    text: textOf(text.slice(start, stop)).replace(/[\n\u2028]/g, ' '),
    href: mark?.href ?? '',
    existing: mark !== undefined,
  }
}

export function setLink(state: State, spot: LinkSpot, text: string, href: string): State {
  const line = state.doc.lines[spot.line]!
  const old = line.text.slice(spot.from, spot.to)
  const title = old[0]?.marks.find((mark) => mark.type === 'link')?.title
  const link: Mark = { type: 'link', href: cleanAddress(href), ...(title ? { title } : {}) }
  const label = text.trim() || href
  const without = (marks: readonly Mark[]): Mark[] => marks.filter((mark) => mark.type !== 'link' && mark.type !== 'plain')

  const cells =
    label === spot.text
      ? markCells(old, (cell) => [...without(cell.marks), link])
      : plain(label, [...without(old[0]?.marks ?? marksAt(line, spot.from)), link])
  const next = { ...line, text: [...line.text.slice(0, spot.from), ...cells, ...line.text.slice(spot.to)] }
  return withLines(state, replaceLine(state.doc.lines, spot.line, next), caret(spot.line, spot.from + cells.length))
}

export function removeLink(state: State, spot: LinkSpot): State {
  const line = state.doc.lines[spot.line]!
  const cells = markCells(line.text.slice(spot.from, spot.to), (cell) => cell.marks.filter((mark) => mark.type !== 'link'))
  const next = { ...line, text: [...line.text.slice(0, spot.from), ...cells, ...line.text.slice(spot.to)] }
  return withLines(state, replaceLine(state.doc.lines, spot.line, next), caret(spot.line, spot.to))
}

const ADDRESS = /(?:^|[\s(\u2028])((?:https?:\/\/|www\.)[^\s<>]*[^\s<>.,;:!?)'"“”*_~]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)$/i

/** Turns an address just finished into a link, as the site would. */
export function linkAddress(state: State): State {
  const { line: index, at } = state.range.head
  const line = state.doc.lines[index]!
  if (!isCollapsed(state.range) || !isText(line)) return state
  const found = ADDRESS.exec(textOf(line.text.slice(0, at)))?.[1]
  if (!found) return state

  const from = at - found.length
  const old = line.text.slice(from, at)
  if (old.some((cell) => cell.marks.some((mark) => mark.type === 'link' || mark.type === 'code'))) return state
  const href = /^https?:/i.test(found) ? found : found.includes('@') && !/^www\./i.test(found) ? `mailto:${found}` : `http://${found}`
  const link: Mark = { type: 'link', href, open: '', close: '' }
  const text = [...line.text.slice(0, from), ...markCells(old, (cell) => [...cell.marks, link]), ...line.text.slice(at)]
  return withLines(state, replaceLine(state.doc.lines, index, { ...line, text }))
}

// --- blocks --------------------------------------------------------------------------------------------

export function activeBlocks(state: State): ReadonlySet<BlockCommand> {
  const lines = [...parts(state)].map(({ index }) => state.doc.lines[index]!)
  const all = (test: (line: Line) => boolean): boolean => lines.length > 0 && lines.every(test)
  const active = new Set<BlockCommand>()
  if (all((line) => line.kind === 'heading' && line.depth <= 2)) active.add('heading')
  if (all((line) => line.kind === 'heading' && line.depth > 2)) active.add('subheading')
  if (all((line) => line.list?.ordered === false)) active.add('bullets')
  if (all((line) => line.list?.ordered === true)) active.add('numbers')
  if (all((line) => line.quote)) active.add('quote')
  return active
}

export function activeMarks(state: State): ReadonlySet<MarkType> {
  if (isCollapsed(state.range)) return new Set(typingMarks(state).map((mark) => mark.type))
  return new Set((['bold', 'italic', 'code', 'link'] as const).filter((type) => isMarked(state, type)))
}

export function setBlock(state: State, command: BlockCommand): State {
  const on = activeBlocks(state).has(command)
  const lines = [...state.doc.lines]
  const { from, to } = edgesOf(state.range)

  for (let index = from.line; index <= to.line; index += 1) {
    const line = lines[index]!
    if (!isText(line) || line.cell) continue
    if (command === 'quote') lines[index] = { ...line, quote: !on }
    else if (command === 'heading' || command === 'subheading') {
      const depth = command === 'heading' ? 2 : 3
      lines[index] = fit(on ? { ...line, kind: 'paragraph', depth: 0 } : { ...line, kind: 'heading', depth, list: null })
    } else {
      const list: ListPlace = { ordered: command === 'numbers', level: line.list?.level ?? 1, more: false }
      lines[index] = { ...line, kind: 'paragraph', depth: 0, list: on ? null : list, number: on ? null : line.number }
    }
  }
  return withLines(state, lines)
}

function outdent(state: State, index: number): State {
  const line = state.doc.lines[index]!
  if (!line.list) return state
  const list = line.list.level > 1 ? { ...line.list, level: line.list.level - 1, more: false } : null
  return withLines(state, replaceLine(state.doc.lines, index, { ...line, list }))
}

/** Tab and Shift+Tab in a list. The same state when there is nothing to do. */
export function indent(state: State, by: 1 | -1): State {
  const { from, to } = edgesOf(state.range)
  const lines = [...state.doc.lines]
  let changed = false

  for (let index = from.line; index <= to.line; index += 1) {
    const line = lines[index]!
    if (!line.list) continue
    const above = lines[index - 1]?.list?.level ?? 0
    const level = Math.max(1, Math.min(line.list.level + by, above + 1, 6))
    if (level === line.list.level) continue
    lines[index] = { ...line, list: { ...line.list, level, more: false } }
    changed = true
  }
  return changed ? withLines(state, lines) : state
}

const TRIGGER = /^(?:(#{1,3})|([-*+])|(\d{1,9})[.)]|(>))$/

/**
 * `## `, `- `, `1. ` or `> ` at the start of a line. Called after the space;
 * the state before stays in the history, so that undoing brings the signs back.
 */
export function autoformat(state: State): State {
  const { line: index, at } = state.range.head
  const line = state.doc.lines[index]!
  if (line.kind !== 'paragraph' || !isCollapsed(state.range) || line.text[at - 1]?.char !== ' ') return state
  const match = TRIGGER.exec(textOf(line.text.slice(0, at - 1)))
  if (!match) return state

  const [, hashes, bullet, number, quote] = match
  if (line.list && !quote) return state
  const base = { ...line, text: line.text.slice(at) }
  const next: Line = hashes
    ? fit({ ...base, kind: 'heading', depth: Math.max(2, hashes.length), list: null })
    : quote
      ? { ...base, quote: true }
      : {
          ...base,
          source: null,
          list: { ordered: bullet === undefined, level: 1, more: false },
          number: number === undefined ? null : Number(number),
        }
  return withLines(state, replaceLine(state.doc.lines, index, next), caret(index, 0))
}

const spliced = <T,>(items: readonly T[], at: number, remove: number, ...add: T[]): T[] => [
  ...items.slice(0, at),
  ...add,
  ...items.slice(at + remove),
]

// --- tables --------------------------------------------------------------------------------------------

function makeTable(rows: ReadonlyArray<ReadonlyArray<Partial<Line>>>, table: TableInfo): Line[] {
  return rows.flatMap((cells, row) =>
    cells.map((line, column) => {
      const { source } = line.cell ?? {}
      return makeLine({ ...line, kind: 'cell', cell: { table, row, column, ...(source ? { source } : {}) } })
    }),
  )
}

export function newTable(rows: ReadonlyArray<ReadonlyArray<readonly Cell[]>>): Line[] {
  const columns = Math.max(...rows.map((cells) => cells.length))
  const full = rows.map((cells) => Array.from({ length: columns }, (_, column) => ({ text: cells[column] ?? [] })))
  return makeTable(full, { id: newId(), align: Array.from({ length: columns }, () => null) }).map(fit)
}

/** Where a new block goes: in place of an empty line, or below the current one. */
function placeBlock(state: State, block: readonly Line[]): State {
  const cleared = deleteSelection(state)
  const { lines } = cleared.doc
  let { line: index } = cleared.range.head
  const line = lines[index]!
  const empty = isText(line) && !line.cell && line.text.length === 0
  if (line.cell) while (lines[index + 1]?.cell?.table.id === line.cell.table.id) index += 1

  const start = empty ? index : index + 1
  return withLines(cleared, [...lines.slice(0, start), ...block, ...lines.slice(empty ? index + 1 : start)], caret(start, 0))
}

export const insertTable = (state: State): State => placeBlock(state, newTable([[[], []], [[], []]]))

export function changeTable(state: State, command: TableCommand): State {
  const { line: index } = state.range.head
  const { lines } = state.doc
  const place = lines[index]?.cell
  if (!place) return state

  const { table } = place
  const start = lines.findIndex((line) => line.cell?.table.id === table.id)
  const own = lines.filter((line) => line.cell?.table.id === table.id)
  const columns = table.align.length
  let rows: Array<Array<Partial<Line>>> = Array.from({ length: own.length / columns }, (_, row) => own.slice(row * columns, (row + 1) * columns))
  let align = [...table.align]
  let { row, column } = place

  switch (command) {
    case 'rowBelow':
      row += 1
      rows.splice(row, 0, Array.from({ length: columns }, () => ({})))
      break
    case 'removeRow':
      rows.splice(row, 1)
      row = Math.min(row, rows.length - 1)
      break
    case 'columnAfter':
      column += 1
      align.splice(column, 0, null)
      rows = rows.map((cells) => spliced(cells, column, 0, {}))
      break
    case 'removeColumn':
      align = spliced(align, column, 1)
      rows = rows.map((cells) => spliced(cells, column, 1))
      column = Math.min(column, align.length - 1)
      break
    case 'removeTable':
      rows = []
  }

  const after = lines.slice(start + own.length)
  if (rows.length === 0 || align.length === 0) {
    const next = isText(after[0]) && !after[0].cell ? after : [makeLine(), ...after]
    return withLines(state, [...lines.slice(0, start), ...next], caret(start, 0))
  }

  const info: TableInfo = align.length === columns ? table : { id: table.id, align }
  // What stands around the cells of a row is of no use with another number of them.
  if (align.length !== columns) {
    rows = rows.map((cells) => cells.map((line) => (line.cell ? { ...line, cell: { ...line.cell, source: undefined } } : line)))
  }
  const cells = makeTable(rows, info)
  const last = own.at(-1)!
  cells[cells.length - 1] = { ...cells.at(-1)!, gap: last.gap, gapTo: last.gapTo }
  return withLines(state, [...lines.slice(0, start), ...cells, ...after], caret(start + row * align.length + column, 0))
}

/** Tab within a table; past the last cell there is a new row. */
export function nextCell(state: State, by: 1 | -1): State {
  const { line: index } = state.range.head
  const { lines } = state.doc
  const id = lines[index]!.cell!.table.id
  const target = lines[index + by]
  if (target?.cell?.table.id === id) return { ...state, range: { anchor: { line: index + by, at: 0 }, head: { line: index + by, at: target.text.length } }, typing: null }
  if (by === -1) return state
  const { align } = lines[index]!.cell!.table
  const next = changeTable(state, 'rowBelow')
  return { ...next, range: caret(next.range.head.line - align.length + 1, 0) }
}

// --- pasting --------------------------------------------------------------------------------------------

/** The selected content, to be put somewhere else. */
export function sliceOf(state: State): Line[] {
  const { from, to } = edgesOf(state.range)
  return state.doc.lines.slice(from.line, to.line + 1).map((line, offset, all) => {
    const start = offset === 0 ? from.at : 0
    const end = offset === all.length - 1 ? to.at : line.text.length
    return isText(line) ? { ...line, text: line.text.slice(start, end) } : line
  })
}

const fresh = (line: Line): Line => {
  const keep = line.kind === 'block' || line.kind === 'rule'
  return { ...line, id: newId(), source: keep ? line.source : null, gap: '', gapTo: null }
}

/** Partly selected tables have no shape left, so their cells become lines. */
function wholeTables(lines: readonly Line[]): Line[] {
  const out: Line[] = []
  for (let index = 0; index < lines.length; ) {
    const table = lines[index]!.cell?.table
    if (!table) {
      out.push(lines[index]!)
      index += 1
      continue
    }
    let end = index
    while (lines[end]?.cell?.table.id === table.id) end += 1
    const own = lines.slice(index, end)
    const columns = table.align.length
    if (own.length % columns === 0 && own[0]!.cell!.column === 0) {
      const rows = Array.from({ length: own.length / columns }, (_, row) => own.slice(row * columns, (row + 1) * columns).map((line) => ({ text: line.text })))
      out.push(...makeTable(rows, { id: newId(), align: table.align }))
    } else out.push(...own.map((line) => makeLine({ text: line.text })))
    index = end
  }
  return out
}

export function insertLines(state: State, pasted: readonly Line[]): State {
  if (pasted.length === 0) return state
  const cleared = deleteSelection(state)
  const { lines } = cleared.doc
  const { line: index, at } = cleared.range.head
  const line = lines[index]!

  if (line.cell || (pasted.length === 1 && isText(pasted[0]) && pasted[0].kind === 'paragraph' && !pasted[0].list && !pasted[0].quote)) {
    // Several lines in one cell can only follow each other.
    const cells = pasted.flatMap((part, count) => (part.text.length > 0 && count > 0 ? [...plain(' '), ...part.text] : part.text))
    const next = fit({ ...line, text: [...line.text.slice(0, at), ...cells, ...line.text.slice(at)] })
    if (!isText(line)) return state
    return withLines(cleared, replaceLine(lines, index, next), caret(index, at + cells.length))
  }

  const block = wholeTables(pasted).map(fresh)
  if (!isText(line)) return withLines(cleared, [...lines.slice(0, index + 1), ...block, ...lines.slice(index + 1)], caret(index + block.length, block.at(-1)!.text.length))

  const before = line.text.slice(0, at)
  const after = line.text.slice(at)
  const first = block[0]!
  const last = block.at(-1)!
  const endAt = last.text.length + (block.length === 1 ? before.length : 0)
  const out = [...block]

  // Running text goes on where the cursor was; a heading or list starts its own line.
  if (before.length > 0) {
    if (first.kind === 'paragraph' && !first.list && !first.quote) out[0] = { ...line, text: [...before, ...first.text], gap: '', gapTo: null }
    else out.unshift({ ...line, text: before, gap: '', gapTo: null })
  }
  let end = out.length - 1
  if (after.length > 0) {
    const tail = out[end]!
    if (isText(tail) && !tail.cell) out[end] = { ...tail, text: [...tail.text, ...after] }
    else out.push({ ...makeLine(line), id: newId(), text: after })
  }
  if (!isText(out[end]) && out[end + 1]) end += 1
  out[out.length - 1] = { ...out.at(-1)!, gap: line.gap, gapTo: line.gapTo }
  const settled = out.map(fit)
  const target = settled[end]!
  const position = target.id === last.id || block.length === 1 ? Math.min(endAt, target.text.length) : Math.max(0, target.text.length - after.length)
  return withLines(cleared, replaceLine(lines, index, ...settled), caret(index + end, position))
}
