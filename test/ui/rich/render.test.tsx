// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { renderMarkdown } from '../../../src/rich/markdown.js'
import * as edit from '../../../src/ui/fields/rich/edit.js'
import { isText, type Line } from '../../../src/ui/fields/rich/model.js'
import { parseDoc } from '../../../src/ui/fields/rich/parse.js'
import { toHtml } from '../../../src/ui/fields/rich/render.js'
import { serialise } from '../../../src/ui/fields/rich/serialise.js'
import { document as markdown, random, siteTexts } from '../../helpers/markdown-corpus.js'

/** Drops what nobody can see: blanks at the ends of lines, and on which side of a tag one is. */
function settle(html: string): string {
  const box = document.createElement('div')
  box.innerHTML = html
  let text = box.innerHTML.replace(/<div><hr><\/div>/g, '<hr>').replace(/ (?:scope|rel|target)="[^"]*"/g, '').replace(/[ \n]+/g, ' ')
  for (let before = ''; before !== text; ) {
    before = text
    text = text
      .replace(/ (<\/(?:strong|em|a|code)>)/g, '$1 ')
      .replace(/(<(?:strong|em|a|code)(?: [^>]*)?>) /g, ' $1')
      .replace(/ (<\/?(?:p|h\d|li|ul|ol|t\w+|blockquote|br|hr)\b[^>]*>)/g, '$1')
      .replace(/(<\/?(?:p|h\d|li|ul|ol|t\w+|blockquote|br|hr)\b[^>]*>) /g, '$1')
      .replace(/  +/g, ' ')
      .replace(/<(p|h\d|strong|em|blockquote)><\/\1>/g, '')
  }
  return text
}
const onSite = (source: string): string => settle(renderToStaticMarkup(<>{renderMarkdown(source)}</>))
const inEditor = (lines: readonly Line[]): string => settle(toHtml(lines))

/** Chips and protected blocks are shown differently on purpose. */
const comparable = (lines: readonly Line[]): boolean =>
  lines.every((line) => line.kind === 'rule' || (isText(line) && line.text.every((cell) => cell.char !== '\ufffc')))

const documents = [
  ...siteTexts('examples/playground/seed/content').map(([, text]) => text),
  ...Array.from({ length: 1500 }, (_, seed) => markdown(random(seed)).replace(/\r\n/g, '\n')),
].filter((text) => text.trim() !== '')

it('shows what visitors see', { timeout: 60_000 }, () => {
  const different = documents.filter((text) => {
    const { lines } = parseDoc(text)!
    return comparable(lines) && inEditor(lines) !== onSite(text)
  })
  expect(different.slice(0, 3).map((text) => [text, inEditor(parseDoc(text)!.lines), onSite(text)])).toEqual([])
})

it('still does after a change', { timeout: 60_000 }, () => {
  const different: unknown[] = []
  documents.forEach((text, seed) => {
    const r = random(seed)
    const state = edit.openState(parseDoc(text)!)
    const line = r.int(state.doc.lines.length)
    const { length } = state.doc.lines[line]!.text
    const range = { anchor: { line, at: r.int(length + 1) }, head: { line, at: r.int(length + 1) } }
    const at = { ...state, range }
    const next = r.pick([
      () => edit.insertText(at, r.pick(['x', '*', '# ', '[a](b)', '|', '\\', '`', '&amp;', '<b>', '_a_'])),
      () => edit.toggleMark(at, r.pick(['bold', 'italic', 'code'])),
      () => edit.splitLine(at),
      () => edit.setBlock(at, r.pick(['heading', 'bullets', 'numbers', 'quote'])),
      () => edit.deleteSelection(at),
    ])()
    const { markdown: source, doc } = serialise(next.doc)
    if (comparable(doc.lines) && inEditor(doc.lines) !== onSite(source)) different.push([text, source, inEditor(doc.lines), onSite(source)])
  })
  expect(different.slice(0, 5)).toEqual([])
})
