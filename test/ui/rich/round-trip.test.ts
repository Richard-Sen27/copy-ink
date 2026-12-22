import { describe, expect, it } from 'vitest'
import { spliceText } from '../../../src/ui/fields/RichTextInput.js'
import * as edit from '../../../src/ui/fields/rich/edit.js'
import { isText } from '../../../src/ui/fields/rich/model.js'
import { parseDoc } from '../../../src/ui/fields/rich/parse.js'
import { serialise } from '../../../src/ui/fields/rich/serialise.js'
import { document, random, siteTexts } from '../../helpers/markdown-corpus.js'

const site = siteTexts('examples/playground/seed/content').map(([, text]) => text)
const made = Array.from({ length: 2000 }, (_, seed) => document(random(seed)))
const documents = [...site, ...made].filter((text) => text.trim() !== '')
const unix = (text: string): string => text.replace(/\r\n?/g, '\n')

// Thousands of documents each, which takes a slow machine a while.
describe('Markdown files', { timeout: 60_000 }, () => {
  it('come back byte for byte when nothing was changed', () => {
    const changed = documents.filter((text) => {
      const written = serialise(parseDoc(unix(text))!)
      return !written.faithful || spliceText(text, written.markdown) !== text
    })
    expect(changed).toEqual([])
  })

  it('protect nothing of what the example site contains', () => {
    expect(site.filter((text) => parseDoc(text)?.lines.some((line) => line.kind === 'block'))).toEqual([])
  })

  it('keep everything around the paragraph that was typed in', () => {
    const wrong: unknown[] = []
    let rewritten = 0
    documents.forEach((original, seed) => {
      const text = unix(original)
      const doc = parseDoc(text)!
      const candidates = doc.lines.flatMap((line, index) => (isText(line) && line.text.length > 0 && !line.cell ? [index] : []))
      if (candidates.length === 0) return
      const index = random(seed).pick(candidates)
      const at = { ...edit.openState(doc), range: edit.caret(index, doc.lines[index]!.text.length) }
      const written = serialise(edit.insertText(at, ' Zed').doc)
      if (!written.faithful) {
        rewritten += 1
        return
      }
      const { raw } = doc.lines[index]!.source!
      const start = doc.lines.slice(0, index).reduce((from, line) => text.indexOf(line.source?.raw ?? line.markdown, from) + (line.source?.raw ?? line.markdown).length, 0)
      const before = text.slice(0, text.indexOf(raw, start))
      const after = text.slice(before.length + raw.length)
      if (!written.markdown.startsWith(before) || !written.markdown.endsWith(after)) wrong.push([text, written.markdown])
    })
    expect(wrong.slice(0, 3)).toEqual([])
    // What the format cannot say, such as text right in front of indented code.
    expect(rewritten).toBeLessThan(documents.length / 200)
  })

  it('stay readable through any series of commands', () => {
    let steps = 0
    let rewritten = 0
    for (let seed = 0; seed < 600; seed += 1) {
      const r = random(seed)
      let state = edit.openState(parseDoc(unix(r.pick(documents)))!)
      for (let step = 0; step < 6; step += 1) {
        const point = (): edit.Point => {
          const line = r.int(state.doc.lines.length)
          return { line, at: r.int(state.doc.lines[line]!.text.length + 1) }
        }
        const anchor = point()
        const at = { ...state, range: { anchor, head: r.chance(0.5) ? anchor : point() } }
        const next = r.pick<() => edit.State>([
          () => edit.insertText(at, r.pick(['x', ' ', '*', 'ä', '# ', '1. ', '[a](b)', 'www.x.de', '|', '\\', '`', '&amp;', '<b>'])),
          () => edit.splitLine(at),
          () => edit.breakLine(at),
          () => edit.deleteSelection(at),
          () => edit.joinBackward({ ...at, range: edit.caret(anchor.line, 0) }),
          () => edit.joinForward({ ...at, range: edit.caret(anchor.line, state.doc.lines[anchor.line]!.text.length) }),
          () => edit.toggleMark(at, r.pick(['bold', 'italic', 'code'])),
          () => edit.setBlock(at, r.pick(['heading', 'subheading', 'bullets', 'numbers', 'quote'])),
          () => edit.indent(at, r.pick([1, -1])),
          () => edit.insertTable(at),
          () => edit.changeTable(at, r.pick(['rowBelow', 'columnAfter', 'removeRow', 'removeColumn', 'removeTable'])),
          () => edit.insertLines({ ...at, range: edit.caret(anchor.line, anchor.at) }, edit.sliceOf(at)),
        ])()
        const written = serialise(next.doc)
        steps += 1
        if (!written.faithful) rewritten += 1
        // Faithful or not, what is shown from here on is what the file says.
        expect(serialise(written.doc).markdown).toBe(written.markdown)
        state = { ...edit.openState(written.doc), range: edit.caret(0, 0) }
      }
    }
    expect(rewritten).toBeLessThan(steps / 100)
  })
})

describe('line endings', () => {
  it('stay as they are around a change, even where they are mixed', () => {
    expect(spliceText('a\r\nb\nc\r\n', 'a\nbX\nc\n')).toBe('a\r\nbX\nc\r\n')
    expect(spliceText('a\r\nb', 'a\nx\nb')).toBe('a\r\nx\r\nb')
    expect(spliceText('a\n\n\nb', 'a\n\nb')).toBe('a\n\nb')
    expect(spliceText('', 'a\nb')).toBe('a\nb')
  })
})
