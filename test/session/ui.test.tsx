// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EditorSessionProvider, ItemEditor, ReviewDialog, type EditorSession } from '../../src/editor/session/index.js'
import { UiRoot } from '../../src/ui/index.js'
import { fakeApi, openSession, staleBase, studioIndex } from '../helpers/session.js'

afterEach(() => {
  cleanup()
  sessionStorage.clear()
})

const show = (session: EditorSession, node: React.ReactNode) =>
  render(<EditorSessionProvider session={session}>{node}</EditorSessionProvider>, { wrapper: UiRoot })

const setTitle = (session: EditorSession, after: string) =>
  session.setValue({ scope: '', locale: 'en', field: 'hero.title', before: 'Hello world', after, schema: { type: 'text' } })

describe('ReviewDialog', () => {
  it('names changes, marks the words that differ, and undoes one', async () => {
    const user = userEvent.setup()
    const session = await openSession()
    setTitle(session, 'Hello there')
    session.setHidden('posts', 'en', 'first', true)
    show(session, <ReviewDialog open onClose={() => {}} />)

    const dialog = screen.getByRole('dialog', { name: 'Review and publish' })
    expect(within(dialog).getByRole('heading', { name: 'The first' })).toBeTruthy()
    expect(dialog.querySelector('del')?.textContent).toBe('world')
    expect(dialog.querySelector('ins')?.textContent).toBe('there')

    await user.click(within(dialog).getByRole('button', { name: 'Undo change: Headline' }))
    expect(session.getState().count).toBe(1)
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(session.valueOf('', 'en', 'hero.title')).toBe('Hello there')
  })

  it('calls options by their label, inside a list too', async () => {
    const level = { type: 'select', options: [{ value: 'hard', label: 'Schwierig' }, { value: 'easy', label: 'Leicht' }] } as const
    const dates = { type: 'list', of: { fields: { level } } } as const
    const index = studioIndex()
    const field = { inherited: false, locked: false }
    const pages = [{
      ...index.pages[0]!,
      fields: [
        { field: 'level', label: 'Level', schema: level, value: 'hard', ...field },
        { field: 'dates', label: 'Dates', schema: dates, value: [], ...field },
      ],
    }]
    const session = await openSession({ api: fakeApi({ studio: async () => ({ ...index, pages }) }) })
    session.setValue({ scope: '', locale: 'en', field: 'level', before: 'hard', after: 'easy', schema: level })
    session.setValue({ scope: '', locale: 'en', field: 'dates', before: [], after: [{ level: 'hard' }], schema: dates })
    show(session, <ReviewDialog open onClose={() => {}} />)

    const text = screen.getByRole('dialog').textContent
    expect(text).toContain('Leicht')
    expect(text).toContain('Schwierig')
    expect(text).not.toMatch(/easy|hard/)
  })

  it('does not publish what the server would refuse', async () => {
    const api = fakeApi()
    const session = await openSession({ api })
    setTitle(session, 'x'.repeat(41))
    show(session, <ReviewDialog open onClose={() => {}} />)

    expect(screen.getByText(/at most 40 characters/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Publish 1 change' }))
    expect(api.publish).not.toHaveBeenCalled()
  })

  it('shows both versions of a conflict and publishes the chosen one', async () => {
    const user = userEvent.setup()
    const publish = vi
      .fn()
      .mockRejectedValueOnce(staleBase([{ scope: '', locale: 'en', field: 'hero.title', theirs: 'Theirs' }]))
      .mockResolvedValue({ ok: true })
    const session = await openSession({ api: fakeApi({ publish }) })
    const onClose = vi.fn()
    setTitle(session, 'Mine')
    show(session, <ReviewDialog open onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Publish 1 change' }))
    expect(await screen.findByText('Theirs')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Keep mine: Headline' }))
    await user.click(screen.getByRole('button', { name: 'Publish 1 change' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(publish.mock.lastCall?.[0].changes).toMatchObject([{ before: 'Theirs', after: 'Mine' }])
  })

  it('asks before undoing everything', async () => {
    const user = userEvent.setup()
    const session = await openSession()
    setTitle(session, 'Hi')
    show(session, <ReviewDialog open onClose={() => {}} />)

    await user.click(screen.getByRole('button', { name: 'Undo all changes' }))
    expect(session.getState().count).toBe(1)
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Undo all changes' }))
    expect(session.getState().count).toBe(0)
  })
})

describe('ItemEditor', () => {
  it('adds an item with an address made from its title, and remembers it until then', async () => {
    const user = userEvent.setup()
    const session = await openSession()
    const onDone = vi.fn()
    const form = <ItemEditor collection="posts" locale="en" slug={null} onDone={onDone} />

    const first = show(session, form)
    await user.click(screen.getByRole('button', { name: 'Add to Blog posts' }))
    expect(onDone).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Title').getAttribute('aria-invalid')).toBe('true')

    await user.type(screen.getByLabelText('Title'), 'First')
    first.unmount()

    show(session, form)
    expect(screen.getByLabelText<HTMLTextAreaElement>('Title').value).toBe('First')
    await user.click(screen.getByRole('button', { name: 'Add to Blog posts' }))

    expect(onDone).toHaveBeenCalledWith('first-2')
    expect(session.getState().changes).toMatchObject([{ kind: 'item-create', slug: 'first-2', values: { title: 'First' } }])
  })

  it('edits an existing item in place', async () => {
    const user = userEvent.setup()
    const session = await openSession()
    show(session, <ItemEditor collection="posts" locale="en" slug="first" onDone={() => {}} />)

    await user.type(screen.getByLabelText('Title'), '!')
    const address = screen.getByLabelText('Web address')
    await user.clear(address)
    await user.type(address, 'second')
    expect(screen.getByText(/already has this web address/)).toBeTruthy()
    await user.type(address, '-try')
    await user.click(screen.getByRole('switch'))

    expect(session.getState().changes).toMatchObject([
      { kind: 'field', field: 'title', before: 'The first', after: 'The first!' },
      { kind: 'item-rename', nextSlug: 'second-try' },
      { kind: 'item-draft', draft: true },
    ])
  })
})
