import { describe, expect, it } from 'vitest'
import * as edit from '../../../src/ui/fields/rich/edit.js'
import { isText, plain, makeLine, textOf } from '../../../src/ui/fields/rich/model.js'
import { parseDoc } from '../../../src/ui/fields/rich/parse.js'
import { serialise } from '../../../src/ui/fields/rich/serialise.js'

/** `|` in the shown text is the cursor, two of them are a selection. The source has none. */
function open(source: string, ...at: ReadonlyArray<readonly [words: string, offset?: number]>): edit.State {
  const state = edit.openState(parseDoc(source)!)
  const points = at.map(([words, offset = 0]) => {
    const line = state.doc.lines.findIndex((each) => isText(each) && textOf(each.text).includes(words))
    return { line, at: textOf(state.doc.lines[line]!.text).indexOf(words) + offset }
  })
  return { ...state, range: { anchor: points[0]!, head: points[1] ?? points[0]! } }
}
const text = (state: edit.State): string => serialise(state.doc).markdown
const type = (state: edit.State, words: string): edit.State => edit.insertText(state, words)

describe('typing', () => {
  it('escapes what would otherwise format', () => {
    expect(text(type(open('one two', ['two']), '*a* _b_ '))).toBe('one \\*a\\* \\_b\\_ two')
    expect(text(type(open('one', ['one']), '# '))).toBe('\\# one')
    expect(text(type(open('one', ['one']), '1. '))).toBe('1\\. one')
  })

  it('goes on in bold after bold, and leaves a link behind', () => {
    expect(text(type(open('a **b** c', ['b', 1]), 'x'))).toBe('a **bx** c')
    expect(text(type(open('a [b](/x) c', ['b', 1]), 'x'))).toBe('a [b](/x)x c')
  })

  it('starts a format before anything is written in it', () => {
    const bold = edit.toggleMark(open('one', ['one', 3]), 'bold')
    expect(edit.activeMarks(bold)).toContain('bold')
    expect(text(type(bold, 'x'))).toBe('one**x**')
  })

  it('turns an address into a link once it is complete', () => {
    expect(text(edit.linkAddress(open('see example@site.de', ['.de', 3])))).toBe('see example@site.de')
    expect(text(edit.linkAddress(open('nothing here', ['here', 4])))).toBe('nothing here')
  })
})

describe('starts of lines', () => {
  const convert = (typed: string): string => text(type(edit.autoformat(type(open('', ['', 0]), typed)), 'a'))
  it.each([
    ['# ', '## a'],
    ['## ', '## a'],
    ['### ', '### a'],
    ['- ', '- a'],
    ['* ', '- a'],
    ['1. ', '1. a'],
    ['> ', '> a'],
  ])('%j becomes %j', (typed, expected) => expect(convert(typed)).toBe(expected))
})

describe('Enter', () => {
  it('splits a paragraph, and gives an item a new one below it', () => {
    expect(text(edit.splitLine(open('one two', [' two'])))).toBe('one\n\ntwo')
    expect(text(type(edit.splitLine(open('* a\n* b\n', ['a', 1])), 'x'))).toBe('* a\n* x\n* b\n')
  })
  it('goes on with plain text after a heading', () => {
    expect(text(type(edit.splitLine(open('## a', ['a', 1])), 'b'))).toBe('## a\n\nb')
  })
  it('leaves a list or a quote from an empty line', () => {
    const item = edit.splitLine(open('- a', ['a', 1]))
    expect(text(type(edit.splitLine(item), 'b'))).toBe('- a\n\nb')
    const quote = edit.splitLine(open('> a', ['a', 1]))
    expect(text(type(edit.splitLine(quote), 'b'))).toBe('> a\n\nb')
  })
  it('with Shift breaks the line only', () => {
    expect(text(type(edit.breakLine(open('ab', ['b'])), 'x'))).toBe('a\\\nxb')
  })
})

describe('deleting at the edges', () => {
  it('joins paragraphs either way', () => {
    expect(text(edit.joinBackward(open('one\n\n**two**', ['two'])))).toBe('one**two**')
    expect(text(edit.joinForward(open('one\n\ntwo', ['one', 3])))).toBe('onetwo')
  })
  it('takes the bullet away before it joins', () => {
    const once = edit.joinBackward(open('one\n\n- two', ['two']))
    expect(text(once)).toBe('one\n\ntwo')
    expect(text(edit.joinBackward(once))).toBe('onetwo')
  })
  it('picks a protected block first, and only then removes it', () => {
    const picked = edit.joinBackward(open('one\n\n```\nx\n```\n\ntwo', ['two']))
    expect(text(picked)).toContain('```')
    expect(text(edit.removeLine(picked, picked.range.head.line))).toBe('one\n\ntwo')
  })
  it('across lines keeps what is on both sides', () => {
    expect(text(edit.deleteSelection(open('one **two**\n\n- three four', ['two', 1], [' four'])))).toBe('one **t** four')
  })
})

describe('formatting', () => {
  it('adds and removes, without the blanks around the words', () => {
    const bold = edit.toggleMark(open('one two three', [' two'], [' three', 1]), 'bold')
    expect(text(bold)).toBe('one **two** three')
    expect(text(edit.toggleMark(bold, 'bold'))).toBe('one two three')
  })
  it('spans lines', () => {
    expect(text(edit.toggleMark(open('one\n\n- two', ['one'], ['two', 3]), 'italic'))).toBe('*one*\n\n- *two*')
  })
  it('shows code the way it is', () => {
    expect(text(edit.toggleMark(open('a \\*b\\* c', ['*b*'], ['*b*', 3]), 'code'))).toBe('a `*b*` c')
  })
  it('changes a block and changes it back', () => {
    const heading = edit.setBlock(open('one\n\ntwo', ['two']), 'heading')
    expect(text(heading)).toBe('one\n\n## two')
    expect(edit.activeBlocks(heading)).toContain('heading')
    expect(text(edit.setBlock(heading, 'heading'))).toBe('one\n\ntwo')
  })
  it('makes one list of several paragraphs, and moves entries in and out', () => {
    const list = edit.setBlock(open('one\n\ntwo', ['one'], ['two']), 'numbers')
    expect(text(list)).toBe('1. one\n2. two')
    const inner = edit.indent({ ...list, range: edit.caret(1, 0) }, 1)
    expect(text(inner)).toBe('1. one\n   1. two')
    expect(text(edit.indent(inner, -1))).toBe('1. one\n2. two')
  })
})

describe('links', () => {
  it('are put on words, changed and taken off', () => {
    const state = open('see here now', ['here'], ['here', 4])
    const linked = edit.setLink(state, edit.linkSpot(state), 'here', 'https://a.de/(x)')
    const source = text(linked)
    const again = open(source, ['here', 2])
    const spot = edit.linkSpot(again)
    expect(spot).toMatchObject({ text: 'here', existing: true })
    expect(text(edit.setLink(again, spot, 'there', '/b'))).toBe('see [there](/b) now')
    expect(text(edit.removeLink(again, spot))).toBe('see here now')
  })
  it('keep the title nobody asked about', () => {
    const state = open('[a](/b "T")', ['a'])
    expect(text(edit.setLink(state, edit.linkSpot(state), 'a', '/c'))).toBe('[a](/c "T")')
  })
})

describe('tables', () => {
  const source = '| a | b |\n| --- | ---: |\n| c | d |'
  it('gain and lose rows and columns', () => {
    expect(text(edit.changeTable(open(source, ['a']), 'columnAfter'))).toBe('| a |  | b |\n| --- | --- | ---: |\n| c |  | d |')
    expect(text(edit.changeTable(open(source, ['c']), 'rowBelow'))).toBe(`${source}\n|  |  |`)
    expect(text(edit.changeTable(open(source, ['c']), 'removeRow'))).toBe('| a | b |\n| --- | ---: |')
    expect(text(edit.changeTable(open(source, ['b']), 'removeColumn'))).toBe('| a |\n| --- |\n| c |')
    expect(text(edit.changeTable(open(source, ['b']), 'removeTable')).trim()).toBe('')
  })
  it('get another row from Tab in the last cell', () => {
    expect(text(type(edit.nextCell(open(source, ['d']), 1), 'x'))).toBe(`${source}\n| x |  |`)
  })
  it('hold a pipe without falling apart', () => {
    expect(text(type(open(source, ['c', 1]), '|'))).toContain('c\\|')
  })
})

describe('pasted lines', () => {
  it('go into the sentence when there is one, and between when there are more', () => {
    const at = open('one two', [' two'])
    expect(text(edit.insertLines(at, [makeLine({ text: plain('X') })]))).toBe('oneX two')
    expect(text(edit.insertLines(at, [makeLine({ text: plain('X') }), makeLine({ text: plain('Y') })]))).toBe('oneX\n\nY two')
  })
  it('bring protected blocks along', () => {
    const source = 'one\n\n```js\nx\n```\n\ntwo'
    const slice = edit.sliceOf(open(source, ['one'], ['two', 3]))
    expect(text(edit.insertLines(open('', ['', 0]), slice))).toBe(source)
  })
})
