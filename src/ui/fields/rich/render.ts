import { Fragment, isValidElement, type ReactNode } from 'react'
import { renderMarkdown } from '../../../rich/markdown.js'
import { copy } from '../../copy.js'
import { BREAK, isText, OBJECT, piecesOf, SOFT, type Cell, type Line, type Piece } from './model.js'

/** Marks a `<br>` that is only there to give an empty line its height. */
export const FILLER = 'data-ci-fill'
/** Marks something protected inside a sentence. One character long. */
export const OBJECT_ATTRIBUTE = 'data-ci-object'

const TAGS = { bold: 'strong', italic: 'em', code: 'code', link: 'a' } as const

export function filler(): HTMLBRElement {
  const br = document.createElement('br')
  br.setAttribute(FILLER, '')
  return br
}

function renderObject({ raw = '', shows = '' }: Cell): HTMLElement {
  const element = document.createElement('span')
  element.setAttribute(OBJECT_ATTRIBUTE, '')
  element.contentEditable = 'false'
  const image = raw.startsWith('!')
  element.className = image ? 'ci-object ci-object-image' : 'ci-object'
  element.textContent = image ? shows || copy.rich.image : raw
  element.title = image ? copy.rich.imageHint : copy.rich.protected
  return element
}

/** The text of a line as elements, nested the way the file will nest them. */
export function renderText(cells: readonly Cell[]): DocumentFragment {
  const out = document.createDocumentFragment()

  const write = (parent: Node, from: number, to: number, inside: readonly Piece[]): void => {
    let index = from
    let next = 0
    let text = ''
    const flush = (): void => {
      if (text) parent.appendChild(document.createTextNode(text))
      text = ''
    }

    while (index < to) {
      const piece = inside[next]
      if (piece && piece.start <= index) {
        flush()
        next += 1
        const children: Piece[] = []
        while (next < inside.length && inside[next]!.start < piece.end) children.push(inside[next++]!)
        const element = document.createElement(TAGS[piece.mark.type as keyof typeof TAGS])
        if (piece.mark.type === 'link') {
          element.setAttribute('href', piece.mark.href!)
          if (piece.mark.title) element.title = piece.mark.title
        }
        write(element, piece.start, piece.end, children)
        parent.appendChild(element)
        index = piece.end
        continue
      }
      const cell = cells[index]!
      if (cell.char === BREAK || cell.char === OBJECT) {
        flush()
        parent.appendChild(cell.char === BREAK ? document.createElement('br') : renderObject(cell))
      } else text += cell.char === SOFT ? ' ' : cell.char
      index += 1
    }
    flush()
  }

  const pieces = piecesOf(cells, { trim: 'none', join: true }).filter((piece) => piece.mark.type !== 'plain')
  write(out, 0, cells.length, pieces)
  // A break at the very end needs something after it to be seen.
  if (cells.length === 0 || cells.at(-1)!.char === BREAK) out.appendChild(filler())
  return out
}

const ATTRIBUTES: Readonly<Record<string, string>> = { className: 'class' }

/** What the site renders for a protected block, without another React root. */
function toDom(node: ReactNode, parent: Node): void {
  if (Array.isArray(node)) node.forEach((child) => toDom(child as ReactNode, parent))
  else if (typeof node === 'string' || typeof node === 'number') parent.appendChild(document.createTextNode(String(node)))
  else if (isValidElement<Record<string, unknown>>(node)) {
    const { children, ...props } = node.props
    if (node.type === Fragment) return toDom(children as ReactNode, parent)
    const element = document.createElement(node.type as string)
    for (const [name, value] of Object.entries(props)) {
      if (typeof value === 'string' || typeof value === 'number') element.setAttribute(ATTRIBUTES[name] ?? name, String(value))
    }
    toDom(children as ReactNode, element)
    parent.appendChild(element)
  }
}

export interface BlockActions {
  readonly onRemove: (id: number) => void
  readonly onSource: () => void
}

function renderProtected(line: Line, definitions: string, actions: BlockActions | null): HTMLElement {
  const element = document.createElement('div')
  element.contentEditable = 'false'

  if (line.kind === 'rule') {
    element.className = 'ci-rule'
    element.appendChild(document.createElement('hr'))
    return element
  }

  element.className = 'ci-protected'
  const content = document.createElement('div')
  toDom(renderMarkdown(`${line.markdown}\n\n${definitions}`), content)
  if (content.textContent!.trim() === '') {
    content.className = 'ci-prose-empty'
    content.textContent = copy.rich.invisible
  }
  element.appendChild(content)

  if (actions) {
    const bar = document.createElement('div')
    bar.className = 'ci-protected-bar'
    const note = document.createElement('span')
    note.textContent = copy.rich.protected
    bar.appendChild(note)
    const button = (label: string, onClick: () => void): void => {
      const control = document.createElement('button')
      control.type = 'button'
      control.className = 'ci-protected-action'
      control.textContent = label
      control.addEventListener('click', onClick)
      bar.appendChild(control)
    }
    button(copy.rich.editSource, actions.onSource)
    button(copy.rich.removeBlock, () => actions.onRemove(line.id))
    element.appendChild(bar)
  }
  return element
}

/** Which element a line gets. Cells and entries sit in others, built below. */
export function elementFor(line: Line, definitions: string, actions: BlockActions | null): HTMLElement {
  if (!isText(line)) return renderProtected(line, definitions, actions)
  return document.createElement(tagFor(line))
}

export function tagFor(line: Line): string {
  if (line.kind === 'cell') return line.cell!.row === 0 ? 'th' : 'td'
  if (line.kind === 'heading') return `h${line.depth}`
  return line.list && !line.loose ? 'div' : 'p'
}

/** Puts the elements of all lines into the lists, quotes and tables they belong to. */
export function arrange(lines: readonly Line[], elements: ReadonlyMap<number, HTMLElement>): Node[] {
  const top: Node[] = []
  let quote: HTMLElement | null = null
  let lists: Array<{ list: HTMLElement; item: HTMLElement; ordered: boolean }> = []
  let table = null as { id: number; body: HTMLElement; row: HTMLElement; index: number } | null
  let quoted = false

  const place = (node: Node): void => {
    if (quote) quote.appendChild(node)
    else top.push(node)
  }

  for (const line of lines) {
    const element = elements.get(line.id)!
    if (!line.quote) quote = null
    else if (!quote || line.startsQuote) {
      quote = document.createElement('blockquote')
      top.push(quote)
      lists = []
    }
    if (line.quote !== quoted) lists = []
    quoted = line.quote

    if (line.cell) {
      const { id } = line.cell.table
      const { row, column, table: info } = line.cell
      if (table?.id !== id) {
        const outer = document.createElement('table')
        const head = document.createElement('thead')
        const body = document.createElement('tbody')
        outer.append(head, body)
        place(outer)
        const first = document.createElement('tr')
        head.appendChild(first)
        table = { id, body, row: first, index: 0 }
      } else if (table.index !== row) {
        table.row = document.createElement('tr')
        table.index = row
        table.body.appendChild(table.row)
      }
      const align = info.align[column]
      if (align) element.setAttribute('align', align)
      else element.removeAttribute('align')
      table.row.appendChild(element)
      lists = []
      continue
    }
    table = null

    if (!line.list) {
      lists = []
      place(element)
      continue
    }

    const { level, ordered, more } = line.list
    lists = lists.slice(0, level)
    let current = lists[level - 1]
    if (more && current) {
      current.item.appendChild(element)
      continue
    }
    if (!current || current.ordered !== ordered || line.startsList) {
      const list = document.createElement(ordered ? 'ol' : 'ul')
      if (ordered && line.number !== null && line.number !== 1) list.setAttribute('start', String(line.number))
      const parent = lists[level - 2]?.item
      if (parent) parent.appendChild(list)
      else place(list)
      current = { list, item: list, ordered }
      lists[level - 1] = current
    }
    current.item = document.createElement('li')
    current.item.appendChild(element)
    current.list.appendChild(current.item)
  }
  return top
}

/** Clean HTML for the clipboard, for whatever it gets pasted into. */
export function toHtml(lines: readonly Line[]): string {
  const elements = new Map(
    lines.map((line) => {
      const element = elementFor(line, '', null)
      if (isText(line)) element.replaceChildren(renderText(line.text))
      return [line.id, element] as const
    }),
  )
  const box = document.createElement('div')
  box.append(...arrange(lines, elements))
  for (const element of box.querySelectorAll(`li > div, [${FILLER}]`)) element.replaceWith(...element.childNodes)
  for (const element of box.querySelectorAll('*')) {
    for (const name of ['contenteditable', 'class', OBJECT_ATTRIBUTE]) element.removeAttribute(name)
  }
  return box.innerHTML
}
