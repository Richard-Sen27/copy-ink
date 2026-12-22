import { expect, it } from 'vitest'
import { displayValue, linkChanges } from '../../src/editor/session/diff.js'

it('says what changed in a formatted text without showing its Markdown', () => {
  const source = '## Title\n\nSome **bold** [link](/x)\\\nand \\*stars\\*.\n\n- one\n  1. two\n  2. three\n\n| a | b |\n| --- | --- |\n| c | d |\n\n---\n\n> said\n'
  expect(displayValue({ type: 'richtext' }, source)).toBe(
    'Title\n\nSome bold link\nand *stars*.\n\n• one\n  1. two\n  2. three\n\na · b\nc · d\n\n―\n\nsaid',
  )
})

it('names a link that leads somewhere else, whatever happened to the words', () => {
  const before = 'See [our work](/work) and [us](/about).'
  expect(linkChanges(before, 'See all of [our work](https://other.example) and [us](/about).')).toEqual({
    removed: ['/work'],
    added: ['https://other.example'],
  })
  expect(linkChanges(before, 'See **[our work](/work)**, [us](/about).')).toEqual({ removed: [], added: [] })
})
