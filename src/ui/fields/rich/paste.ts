import { sanitiseHref } from '../../../rich/markdown.js'
import { newTable } from './edit.js'
import { BREAK, cleanAddress, makeLine, plain, type Cell, type Line, type ListPlace, type Mark } from './model.js'

/**
 * Formatting from elsewhere, read into lines. The document it is parsed into
 * never runs or loads anything, and only text and known marks leave it.
 */
export function readHtml(html: string): Line[] {
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  const lines: Line[] = []
  let current: Cell[] = []

  interface Place {
    readonly marks: readonly Mark[]
    readonly shape: Partial<Line>
    /** Inside `<pre>`, where blanks and line breaks count. */
    readonly literal: boolean
    /** In a table cell, which holds one run of text and nothing else. */
    readonly inCell?: boolean
  }

  const finish = ({ shape }: Place): void => {
    const text = tidy(current)
    current = []
    if (text.length > 0) lines.push(makeLine({ ...shape, text }))
  }

  const visit = (node: Node, place: Place): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node as Text).data.replace(/\u00a0/g, ' ')
      if (place.literal) current.push(...plain(text.replace(/\n/g, BREAK), place.marks))
      else current.push(...plain(text.replace(/\s+/g, ' '), place.marks))
      return
    }
    if (!(node instanceof HTMLElement) || isHidden(node)) return

    const tag = node.tagName
    const marks = marksOf(node, place)
    const inside = (more: Partial<Place> = {}): void => {
      for (const child of node.childNodes) visit(child, { ...place, marks, ...more })
    }
    const block = (shape: Partial<Line>, more: Partial<Place> = {}): void => {
      finish(place)
      const next = { ...place, marks, shape, ...more }
      for (const child of node.childNodes) visit(child, next)
      finish(next)
    }

    if (tag === 'BR') {
      current.push({ char: BREAK, marks: [] })
      return
    }
    if (place.inCell) {
      if (/^(?:H[1-6]|LI|PRE|TR)$/.test(tag) || BLOCKS.has(tag)) current.push(...plain(' '))
      return inside()
    }
    if (/^H[1-6]$/.test(tag)) {
      // The page has a title of its own, so the largest one here is the second.
      block({ kind: 'heading', depth: Number(tag[1]) <= 2 ? 2 : 3 }, { marks: marks.filter((mark) => mark.type !== 'bold') })
      return
    }
    if (tag === 'UL' || tag === 'OL') {
      finish(place)
      const level = Math.min((place.shape.list?.level ?? 0) + 1, 6)
      const list: ListPlace = { ordered: tag === 'OL', level, more: false }
      for (const child of node.childNodes) visit(child, { ...place, marks, shape: { ...place.shape, kind: 'paragraph', depth: 0, list } })
      return
    }
    if (tag === 'LI') return block(place.shape.list ? place.shape : { list: { ordered: false, level: 1, more: false } })
    if (tag === 'BLOCKQUOTE') return block({ quote: true })
    if (tag === 'PRE') return block(place.shape, { literal: true, marks: [{ type: 'code' }] })
    if (tag === 'HR') {
      finish(place)
      lines.push(makeLine({ kind: 'rule', markdown: '---' }))
      return
    }
    if (tag === 'TABLE') {
      finish(place)
      const rows = [...node.querySelectorAll('tr')]
        .filter((row) => row.closest('table') === node)
        .map((row) =>
          [...row.children].map((cell) => {
            for (const child of cell.childNodes) visit(child, { ...place, marks: [], shape: {}, inCell: true })
            const rest = tidy(current)
            current = []
            return rest
          }),
        )
        .filter((cells) => cells.length > 0)
      if (rows.length > 0) lines.push(...newTable(rows))
      return
    }

    const word = /mso-list:\s*l\d+\s+level(\d+)/i.exec(node.getAttribute('style') ?? '')
    if (word) {
      // Word writes its lists as paragraphs that begin with a typed bullet.
      const bullet = [...node.querySelectorAll('span')].find((span) => /mso-list:\s*Ignore/i.test(span.getAttribute('style') ?? ''))
      const ordered = /^\s*(?:\d+|[a-z]+)[.)]/i.test(bullet?.textContent ?? '')
      return block({ list: { ordered, level: Math.min(Number(word[1]), 6), more: false } })
    }
    if (BLOCKS.has(tag)) block(place.shape)
    else inside()
  }

  const start: Place = { marks: [], shape: {}, literal: false }
  for (const child of body.childNodes) visit(child, start)
  finish(start)
  return lines
}

const BLOCKS = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'FIGURE', 'FIGCAPTION', 'ADDRESS', 'DL', 'DT', 'DD', 'NAV', 'FORM', 'DETAILS', 'SUMMARY'])

function isHidden(element: HTMLElement): boolean {
  const style = element.getAttribute('style') ?? ''
  return (
    /^(?:SCRIPT|STYLE|TEMPLATE|NOSCRIPT|TITLE|META|LINK|HEAD|IFRAME|OBJECT|SVG|BUTTON|SELECT|TEXTAREA|INPUT)$/i.test(element.tagName) ||
    /display:\s*none|mso-list:\s*Ignore|mso-hide:\s*all/i.test(style)
  )
}

/** Tags say it, or styles do: Google Docs wraps everything in `<b>` that is not bold. */
function marksOf(element: HTMLElement, place: { marks: readonly Mark[]; shape: Partial<Line> }): readonly Mark[] {
  let marks = place.marks
  const set = (type: Mark['type'], on: boolean): void => {
    const has = marks.some((mark) => mark.type === type)
    if (on && !has) marks = [...marks, { type }]
    if (!on && has) marks = marks.filter((mark) => mark.type !== type)
  }
  const style = element.getAttribute('style') ?? ''
  const tag = element.tagName

  const weight = /font-weight:\s*(\w+)/i.exec(style)?.[1]
  if (weight) set('bold', weight === 'bold' || weight === 'bolder' || Number(weight) >= 600)
  else if (tag === 'B' || tag === 'STRONG') set('bold', true)
  if (place.shape.kind === 'heading') set('bold', false)

  const slant = /font-style:\s*(\w+)/i.exec(style)?.[1]
  if (slant) set('italic', slant !== 'normal')
  else if (tag === 'I' || tag === 'EM' || tag === 'CITE') set('italic', true)

  if (tag === 'CODE' || tag === 'KBD' || tag === 'SAMP') set('code', true)

  const href = tag === 'A' ? sanitiseHref(element.getAttribute('href') ?? '') : null
  // A place on the page it was copied from leads nowhere here.
  if (href && !href.startsWith('#')) marks = [...marks.filter((mark) => mark.type !== 'link'), { type: 'link', href: cleanAddress(href) }]
  return marks
}

/** One blank where there were several, none at the edges or around line breaks. */
function tidy(cells: readonly Cell[]): Cell[] {
  const out: Cell[] = []
  for (const cell of cells) {
    const last = out.at(-1)
    if (cell.char === ' ' && (!last || last.char === ' ' || last.char === BREAK)) continue
    if (cell.char === BREAK && last?.char === ' ') out.pop()
    out.push(cell)
  }
  while (out.length > 0 && (out.at(-1)!.char === ' ' || out.at(-1)!.char === BREAK)) out.pop()
  while (out[0]?.char === BREAK) out.shift()
  return out
}

/** Every line of plain text is one here as well, the way Google Docs does it. */
export function readPlain(text: string): Line[] {
  return text
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line) => makeLine({ text: plain(line) }))
}
