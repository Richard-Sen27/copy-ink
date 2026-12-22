// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RichTextInput } from '../../../src/ui/fields/RichTextInput.js'
import type { FieldValue } from '../../../src/core/fields.js'

/** As much of an editing browser as the field asks for. The real ones are tried by hand. */
beforeEach(() => {
  Object.defineProperty(InputEvent.prototype, 'getTargetRanges', { configurable: true, value: () => [] })
})
afterEach(() => {
  cleanup()
  delete (InputEvent.prototype as { getTargetRanges?: unknown }).getTargetRanges
})

function setup(initial: string, props: { disabled?: boolean } = {}) {
  const onChange = vi.fn()
  let set: (value: string) => void = () => {}
  function Form(): React.ReactNode {
    const [value, setValue] = useState<FieldValue | undefined>(initial)
    set = setValue
    return (
      <RichTextInput
        id="field"
        label="Text"
        schema={{ type: 'richtext' }}
        value={value}
        context={{ allowedHosts: [], maxUploadBytes: 0, imageUrl: (src) => src, onUpload: vi.fn() }}
        onChange={(next) => {
          onChange(next)
          setValue(next)
        }}
        {...props}
      />
    )
  }
  render(<Form />)
  const text = screen.getByRole('textbox', { name: 'Text' })
  const select = (words: string, from = 0, to = from): void => {
    const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()
    while (node && !node.textContent!.includes(words)) node = walker.nextNode()
    const start = node!.textContent!.indexOf(words)
    act(() => {
      text.focus()
      document.getSelection()!.setBaseAndExtent(node!, start + from, node!, start + to)
    })
  }
  const input = (inputType: string, data: string | null = null): void => {
    act(() => {
      text.dispatchEvent(new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true }))
    })
  }
  return { onChange, text, select, input, set: (value: string) => act(() => set(value)), last: () => onChange.mock.lastCall?.[0] as string }
}

const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe('formatted text field', () => {
  it('shows text, not Markdown, and says nothing until something changes', () => {
    const { text, onChange } = setup('## Hello\r\n\r\n*  **a**\r\n')
    expect(text.innerHTML).toBe('<h2>Hello</h2><ul><li><div><strong>a</strong></div></li></ul>')
    expect(text.getAttribute('aria-multiline')).toBe('true')
    press('Markdown')
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Text' }).value).toBe('## Hello\n\n*  **a**\n')
    press('Formatted')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('writes a change into the file as it was, line endings included', () => {
    const { select, input, last } = setup('*  odd\r\n\r\nplain word\r\n')
    select('word', 0, 4)
    press('Bold')
    expect(last()).toBe('*  odd\r\n\r\nplain **word**\r\n')
    input('deleteContentBackward')
    expect(last()).toBe('*  odd\r\n\r\nplain \r\n'.replace('plain ', 'plain'))
  })

  it('undoes across everything, changes from outside too', () => {
    const { select, input, set, last, text } = setup('one')
    select('one', 3)
    input('insertParagraph')
    set('from outside')
    expect(text.textContent).toBe('from outside')
    input('historyUndo')
    input('historyUndo')
    expect(last()).toBe('one')
    input('historyRedo')
    expect(screen.getByRole('button', { name: 'Undo' }).getAttribute('aria-disabled')).toBeNull()
  })

  it('keeps the elements of lines that did not change', () => {
    const { select, input, text } = setup('one\n\ntwo\n\nthree')
    const [first, , third] = text.children
    select('two', 1)
    input('insertParagraph')
    expect(text.children).toHaveLength(4)
    expect(text.children[0]).toBe(first)
    expect(text.children[3]).toBe(third)
  })

  it('shows the state at the cursor', () => {
    const { select } = setup('plain **bold**\n\n- item')
    select('bold', 2)
    expect(screen.getByRole('button', { name: 'Bold' }).getAttribute('aria-pressed')).toBe('true')
    select('item', 1)
    expect(screen.getByRole('button', { name: 'Bold' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Bulleted list' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('group', { name: 'List' })).toBeTruthy()
  })

  it('shows what it cannot edit, and removes it only when asked', () => {
    const { last, text } = setup('one\n\n<div>Raw</div>\n\ntwo')
    expect(text.querySelector('.ci-protected')?.textContent).toContain('Raw')
    expect(text.querySelector('.ci-protected')?.getAttribute('contenteditable')).toBe('false')
    press('Remove')
    expect(last()).toBe('one\n\ntwo')
  })

  it('never puts pasted markup into the page', () => {
    const { select, text, last } = setup('one')
    select('one', 3)
    const data = { 'text/html': '<p> <b onclick="x()">two</b><img src="x" onerror="x()"></p>', 'text/plain': 'two' }
    fireEvent.paste(text, { clipboardData: { getData: (type: keyof typeof data) => data[type] } })
    expect(last()).toBe('one**two**')
    expect(text.innerHTML).toBe('<p>one<strong>two</strong></p>')
  })

  it('cannot be edited while disabled', () => {
    const { text } = setup('one', { disabled: true })
    expect(text.getAttribute('contenteditable')).toBe('false')
    expect(text.getAttribute('aria-disabled')).toBe('true')
  })

  it('opens where the page was clicked, or at the start', () => {
    const place = (cursorAt?: number): [string | undefined, number] => {
      cleanup()
      render(
        <RichTextInput
          id="field"
          label="Text"
          schema={{ type: 'richtext' }}
          value={'## One two\n\n- three **four**\n'}
          onChange={vi.fn()}
          context={{ allowedHosts: [], maxUploadBytes: 0, imageUrl: (src) => src, onUpload: vi.fn() }}
          autoFocus
          cursorAt={cursorAt}
        />,
      )
      const { anchorNode, anchorOffset } = document.getSelection()!
      return [anchorNode?.textContent ?? undefined, anchorOffset]
    }
    expect(place()).toEqual(['One two', 0])
    expect(place(4)).toEqual(['One two', 5])
    expect(place(6)).toEqual(['One two', 7])
    expect(place(13)).toEqual(['four', 2])
    expect(place(99)).toEqual(['One two', 0])
  })

  it('closes the link form with Escape, and only that', () => {
    const { select } = setup('one')
    select('one', 1)
    press('Link')
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Web address or email' }), { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Link' })).toBeNull()
  })
})
