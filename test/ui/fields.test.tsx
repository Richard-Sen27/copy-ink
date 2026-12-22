// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FieldSchema } from '../../src/config/index.js'
import { validateValue, type FieldValue } from '../../src/core/fields.js'
import { FieldInput, UiRoot, type FieldContext } from '../../src/ui/index.js'
import { readUpload, uniqueFilename } from '../../src/ui/fields/image-file.js'

const context: FieldContext = {
  allowedHosts: [],
  maxUploadBytes: 1024 * 1024,
  imageUrl: (src) => `/content/${src}`,
  onUpload: () => {},
}

function setup(schema: FieldSchema, initial: FieldValue, options: { validate?: boolean; original?: FieldValue } = {}) {
  const onChange = vi.fn<(value: FieldValue) => void>()

  function Host(): React.ReactNode {
    const [value, setValue] = useState(initial)
    return (
      <FieldInput
        id="field"
        label="Field"
        schema={schema}
        value={value}
        original={options.original}
        context={context}
        error={options.validate ? validateValue(schema, value) : null}
        onChange={(next) => {
          onChange(next)
          setValue(next)
        }}
      />
    )
  }

  render(<Host />, { wrapper: UiRoot })
  return { onChange, user: userEvent.setup(), last: () => onChange.mock.lastCall?.[0] }
}

/** What a screen reader says after the name. */
function descriptionOf(element: Element): string {
  return (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? `missing #${id}`)
    .join(' | ')
}

afterEach(cleanup)

describe('errors and hints', () => {
  it.each<[string, FieldSchema, FieldValue]>([
    ['text', { type: 'text', required: true, description: 'Help' }, ''],
    ['richtext', { type: 'richtext', required: true, description: 'Help' }, ''],
    ['number', { type: 'number', required: true, description: 'Help' }, null],
    ['date', { type: 'date', required: true, description: 'Help' }, ''],
    ['select', { type: 'select', required: true, description: 'Help', options: ['a'] }, ''],
  ])('belong to the %s input', (_, schema, value) => {
    setup(schema, value, { validate: true })
    const input = screen.getByLabelText('Field')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(descriptionOf(input)).toBe('This cannot be empty. | Help')
  })

  it('reach the field inside a list entry, which says where to look', async () => {
    const { user } = setup(
      { type: 'list', itemLabel: 'Link', of: { fields: { label: { type: 'text', required: true } } } },
      [{ label: 'Home' }, { label: '' }],
      { validate: true },
    )
    await user.click(screen.getByRole('button', { name: /^Link 2\s*Needs attention/ }))
    expect(descriptionOf(screen.getByLabelText('Label'))).toBe('This cannot be empty.')
  })
})

describe('simple inputs', () => {
  it('keeps a one-line text on one line, even when pasted', () => {
    const { last } = setup({ type: 'text' }, '')
    fireEvent.change(screen.getByLabelText('Field'), { target: { value: 'one\n  two' } })
    expect(last()).toBe('one two')
  })

  it('stores numbers as numbers and understands a decimal comma', async () => {
    const { user, last } = setup({ type: 'number' }, 2)
    const input = screen.getByLabelText<HTMLInputElement>('Field')
    await user.clear(input)
    expect(last()).toBeNull()
    await user.type(input, '1,50')
    expect(last()).toBe(1.5)
    expect(input.value).toBe('1,50')
  })

  it('does not lose a time of day it cannot show', () => {
    const { last } = setup({ type: 'date' }, '2026-04-02T09:30')
    fireEvent.change(screen.getByLabelText('Field'), { target: { value: '2026-05-01' } })
    expect(last()).toBe('2026-05-01T09:30')
  })

  it('keeps showing a chosen option that no longer exists', () => {
    setup({ type: 'select', options: ['a', 'b'], required: true }, 'old')
    expect(screen.getByLabelText<HTMLSelectElement>('Field').value).toBe('old')
  })
})

// This DOM has no `beforeinput`, which is when the field falls back to the Markdown.
describe('rich text as Markdown', () => {
  it('sends nothing back for text that was only looked at', async () => {
    const source = '*  odd\r\n\r\n\r\n__kept__  \r\n'
    const { user, onChange } = setup({ type: 'richtext' }, source)
    await user.click(screen.getByLabelText('Field'))
    expect(screen.queryByRole('button', { name: 'Formatted' })).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('changes only the formatted words, line endings included', async () => {
    const { user, last } = setup({ type: 'richtext' }, '*  odd\r\n\r\nplain word')
    const area = screen.getByLabelText<HTMLTextAreaElement>('Field')
    area.setSelectionRange(area.value.length - 4, area.value.length)
    await user.click(screen.getByRole('button', { name: 'Bold' }))
    expect(last()).toBe('*  odd\r\n\r\nplain **word**')
    expect(area.value.slice(area.selectionStart, area.selectionEnd)).toBe('word')
  })

  it('makes a link from what people type, and explains what it cannot use', async () => {
    const { user, last } = setup({ type: 'richtext' }, 'word')
    screen.getByLabelText<HTMLTextAreaElement>('Field').setSelectionRange(0, 4)
    await user.click(screen.getByRole('button', { name: 'Link' }))

    const address = screen.getByLabelText('Web address or email')
    await user.type(address, 'nonsense{Enter}')
    expect(descriptionOf(address)).toContain('Enter a web address')

    await user.clear(address)
    await user.type(address, 'example.com{Enter}')
    expect(last()).toBe('[word](https://example.com)')
  })
})

describe('list', () => {
  const tags: FieldSchema = { type: 'list', itemLabel: 'Tag', max: 4, of: { type: 'text' } }

  it('reorders by button, keeps focus there, and says so', async () => {
    const { user, last } = setup(tags, ['a', 'b', 'c'])
    await user.click(screen.getByRole('button', { name: 'Move down: a' }))
    expect(last()).toEqual(['b', 'a', 'c'])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move down: a' }))
    await vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe('a moved to 2 of 3.'))

    await user.keyboard('{Enter}')
    expect(last()).toEqual(['b', 'c', 'a'])
    // At the end the button does nothing, but must not drop the focus it has.
    await user.keyboard('{Enter}')
    expect(last()).toEqual(['b', 'c', 'a'])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move down: a' }))
  })

  it('reorders by dragging, and Escape calls it off', () => {
    const { onChange, last } = setup(tags, ['a', 'b', 'c'])
    const rows = [...document.querySelectorAll('.ci-row')]
    rows.forEach((row, index) => {
      row.getBoundingClientRect = () => ({ top: index * 40, height: 40 }) as DOMRect
    })
    const pick = (): boolean => fireEvent.pointerDown(rows[0]!.querySelector('.ci-grip')!, { button: 0, clientY: 20 })

    pick()
    fireEvent.pointerMove(document, { clientY: 70 })
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.pointerUp(document)
    expect(onChange).not.toHaveBeenCalled()

    pick()
    fireEvent.pointerMove(document, { clientY: 70 })
    fireEvent.pointerUp(document)
    expect(last()).toEqual(['b', 'a', 'c'])
  })

  it('removes with undo, onto the list as it is by then', async () => {
    const { user, last } = setup(tags, ['a', 'b'])
    await user.click(screen.getByRole('button', { name: 'More actions for a' }))
    await user.click(screen.getByRole('menuitem', { name: 'Remove' }))
    expect(last()).toEqual(['b'])

    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    await user.keyboard('c')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(last()).toEqual(['a', 'b', 'c'])
  })

  it('stops at the maximum and says why', async () => {
    const { user } = setup(tags, ['a', 'b', 'c'])
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add tag' }).disabled).toBe(true)
    expect(screen.getByText('You can have up to 4.')).toBeTruthy()
  })

  it('keeps an entry’s fields it does not know about', async () => {
    const { user, last } = setup({ type: 'list', of: { fields: { label: { type: 'text' } } } }, [
      { label: 'Home', icon: 'house' },
    ])
    await user.click(screen.getByRole('button', { name: 'Home' }))
    await user.type(screen.getByLabelText('Label'), '!')
    expect(last()).toEqual([{ label: 'Home!', icon: 'house' }])
  })
})

describe('image', () => {
  const image = { _type: 'image', src: 'old.jpg', alt: 'Old', focus: 'top' }

  it('shows what is being replaced and can go back to it', async () => {
    const { user, last } = setup({ type: 'image' }, { ...image, src: 'new.jpg' }, { original: image })
    expect([...document.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual([
      '/content/old.jpg',
      '/content/new.jpg',
    ])
    await user.click(screen.getByRole('button', { name: 'Keep the current image' }))
    expect(last()).toEqual(image)
  })

  it('edits the description and leaves the rest of the node alone', async () => {
    const { user, last } = setup({ type: 'image' }, image)
    await user.type(screen.getByLabelText('Image description'), '!')
    expect(last()).toEqual({ ...image, alt: 'Old!' })
  })

  it('explains a file it cannot use, without the technical name', async () => {
    const pdf = new File(['x'], 'a.pdf', { type: 'application/pdf' })
    expect(await readUpload(pdf, 100)).toMatchObject({ ok: false, problem: expect.stringContaining('not an image') })
    const big = new File(['x'.repeat(200)], 'a.png', { type: 'image/png' })
    expect(await readUpload(big, 100)).toMatchObject({ ok: false, problem: expect.stringContaining('too large') })
  })

  it('names files by content, so two photos called the same do not collide', () => {
    expect(uniqueFilename('img.jpg', 'AAAA')).not.toBe(uniqueFilename('img.jpg', 'BBBB'))
    expect(uniqueFilename('img.jpg', 'AAAA')).toBe(uniqueFilename('img.jpg', 'AAAA'))
  })
})
