import { describe, expect, it } from 'vitest'
import {
  activeCommands,
  applyCommand,
  continueBlock,
  linkAt,
  normaliseAddress,
  removeLink,
  setLink,
  type RichCommand,
  type TextState,
} from '../../src/ui/fields/markdown-commands.js'

/** `[` and `]` mark the selection, `|` a bare caret. */
function state(marked: string): TextState {
  const caret = marked.indexOf('|')
  if (caret !== -1) return { value: marked.replace('|', ''), start: caret, end: caret }
  const start = marked.indexOf('⟦')
  const end = marked.indexOf('⟧') - 1
  return { value: marked.replace(/[⟦⟧]/g, ''), start, end }
}

function show({ value, start, end }: TextState): string {
  return start === end
    ? `${value.slice(0, start)}|${value.slice(start)}`
    : `${value.slice(0, start)}⟦${value.slice(start, end)}⟧${value.slice(end)}`
}

const run = (marked: string, command: RichCommand): string => show(applyCommand(state(marked), command))

describe('inline marks', () => {
  it.each([
    ['a ⟦word⟧ here', 'bold', 'a **⟦word⟧** here'],
    ['a **⟦word⟧** here', 'bold', 'a ⟦word⟧ here'],
    ['a ⟦**word**⟧ here', 'bold', 'a ⟦word⟧ here'],
    ['a **⟦word⟧** here', 'italic', 'a ***⟦word⟧*** here'],
    ['a ***⟦word⟧*** here', 'bold', 'a *⟦word⟧* here'],
    ['a wo|rd here', 'italic', 'a *⟦word⟧* here'],
    ['a ⟦word ⟧here', 'bold', 'a **⟦word⟧** here'],
    ['|', 'bold', '**|**'],
  ] as const)('%s, %s', (from, command, to) => expect(run(from, command)).toBe(to))

  it('marks each line, since one pair of stars cannot span list entries', () => {
    expect(run('⟦- one\n- two⟧', 'bold')).toBe('⟦- **one**\n- **two**⟧')
  })
})

describe('blocks', () => {
  it.each([
    ['tit|le', 'heading', '## tit|le'],
    ['## tit|le', 'heading', 'tit|le'],
    ['## tit|le', 'subheading', '### tit|le'],
    ['⟦one\ntwo⟧', 'numbers', '⟦1. one\n2. two⟧'],
    ['⟦1. one\n2. two⟧', 'bullets', '⟦- one\n- two⟧'],
    ['⟦* one\n* two⟧', 'bullets', '⟦one\ntwo⟧'],
    ['⟦one\n⟧two', 'quote', '⟦> one⟧\ntwo'],
  ] as const)('%s, %s', (from, command, to) => expect(run(from, command)).toBe(to))

  it('sets a list apart from the paragraph above, or it would join it', () => {
    expect(run('intro\non|e', 'bullets')).toBe('intro\n\n- on|e')
  })

  it('leaves every other line exactly as the developer wrote it', () => {
    const before = '*  odd   spacing\n\n\n__bold__  \n'
    const after = '\n\n\t* nested\n***\n'
    const next = applyCommand({ value: `${before}target${after}`, start: before.length, end: before.length }, 'heading')
    expect(next.value).toBe(`${before.trimEnd()}  \n\n## target${after}`)
  })
})

it('knows what the selection already is', () => {
  expect([...activeCommands(state('- a **wo|rd**'))].sort()).toEqual(['bold', 'bullets'])
  expect([...activeCommands(state('plain| text'))]).toEqual([])
})

describe('Enter', () => {
  it('continues a list, counts up, and stops on an empty entry', () => {
    expect(show(continueBlock(state('- one|'))!)).toBe('- one\n- |')
    expect(show(continueBlock(state('9. nine|'))!)).toBe('9. nine\n10. |')
    expect(show(continueBlock(state('- one\n- |'))!)).toBe('- one\n|')
    expect(continueBlock(state('plain|'))).toBeNull()
  })
})

describe('links', () => {
  it('links the selection and edits or removes an existing link', () => {
    const plain = state('see ⟦our work⟧ now')
    const linked = setLink(plain, linkAt(plain), 'our work', '/work')
    expect(linked.value).toBe('see [our work](/work) now')

    const inside = { ...linked, start: 6, end: 6 }
    expect(linkAt(inside)).toMatchObject({ existing: true, text: 'our work', href: '/work' })
    expect(removeLink(inside, linkAt(inside)).value).toBe(plain.value)
  })

  it('cannot be broken by brackets in the text or address', () => {
    const plain = state('|')
    expect(setLink(plain, linkAt(plain), 'a [b]', 'https://x.test/a_(b)').value).toBe(
      '[a \\[b\\]](https://x.test/a_%28b%29)',
    )
  })

  it.each([
    ['www.example.com', 'https://www.example.com'],
    ['example.com/a?b=c', 'https://example.com/a?b=c'],
    ['me@example.com', 'mailto:me@example.com'],
    ['/contact', '/contact'],
    ['#top', '#top'],
    ['tel:+4940123', 'tel:+4940123'],
    ['javascript:alert(1)', null],
    ['contact', null],
    ['', null],
  ])('reads %s as %s', (input, expected) => expect(normaliseAddress(input)).toBe(expected))
})
