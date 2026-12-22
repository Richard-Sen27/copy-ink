import { expect, it } from 'vitest'
import { displayValue } from '../../src/editor/session/diff.js'

it('says what changed in a formatted text without showing its Markdown', () => {
  const source = '## Title\n\nSome **bold** [link](/x)\\\nand \\*stars\\*.\n\n- one\n  1. two\n  2. three\n\n| a | b |\n| --- | --- |\n| c | d |\n\n---\n\n> said\n'
  expect(displayValue({ type: 'richtext' }, source)).toBe(
    'Title\n\nSome bold link\nand *stars*.\n\n• one\n  1. two\n  2. three\n\na · b\nc · d\n\n―\n\nsaid',
  )
})
