// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EditorRoot, type EditorRouter } from '../../src/editor/EditorRoot.js'
import { EDITOR_CONTAINER_ID, mountEditor } from '../../src/editor/mount.js'
import { EditorSessionProvider, type EditorSession } from '../../src/editor/session/index.js'
import { UiRoot } from '../../src/ui/index.js'
import { bootConfig, openSession } from '../helpers/session.js'

const attributes = 'data-copy-scope="" data-copy-locale="en" data-copy-mirror="content"'
const page = document.createElement('main')
let session: EditorSession
let router: EditorRouter

const title = (): HTMLElement => page.querySelector('[data-copy-field="hero.title"]')!

beforeEach(async () => {
  page.innerHTML = `
    <h1><span data-copy-field="hero.title" data-copy-kind="text" data-copy-fallback="de" ${attributes}>Hello world</span></h1>
    <a href="#there"><span data-copy-field="legal" data-copy-kind="text" ${attributes}>Fixed</span></a>`
  document.body.appendChild(page)
  localStorage.setItem('copy-ink:hint-seen', '1')
  session = await openSession()
  router = { push: vi.fn(), refresh: vi.fn() }
  render(
    <EditorSessionProvider session={session}>
      <EditorRoot host={document.createElement('div')} pathname="/" router={router} />
    </EditorSessionProvider>,
    { wrapper: UiRoot },
  )
  await waitFor(() => expect(title().tabIndex).toBe(0))
})

afterEach(() => {
  cleanup()
  session.close()
  sessionStorage.clear()
  document.body.innerHTML = ''
})

describe('EditorRoot', () => {
  it('previews while typing, and takes it back on Escape with a way to change one’s mind', async () => {
    const user = userEvent.setup()
    await user.click(title())
    const popover = screen.getByRole('dialog', { name: 'Edit Headline' })
    expect(within(popover).getByText(/Not translated yet, showing German/)).toBeTruthy()

    await user.type(within(popover).getByRole('textbox'), '!')
    await waitFor(() => expect(title().textContent).toBe('Hello world!'))

    await user.keyboard('{Escape}')
    await waitFor(() => expect(title().textContent).toBe('Hello world'))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(title().textContent).toBe('Hello world!'))
  })

  it('never takes formatted text for the value behind it', async () => {
    page.insertAdjacentHTML('beforeend', `<p><span data-copy-field="price" data-copy-kind="text" data-copy-formatted="true" ${attributes}>€1,250</span></p>`)
    const price = page.querySelector<HTMLElement>('[data-copy-field="price"]')!
    await waitFor(() => expect(price.tabIndex).toBe(0))
    await userEvent.click(price)

    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('')
    expect(screen.getByText(/in its own wording/)).toBeTruthy()
  })

  it('keeps an edit when the client clicks elsewhere', async () => {
    const user = userEvent.setup()
    await user.click(title())
    await user.type(screen.getByRole('textbox'), '!')
    await user.click(page)

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(session.getState().count).toBe(1)
    expect(screen.getByRole('button', { name: 'Review and publish, 1 change' })).toBeTruthy()
  })

  it('offers both meanings of a click on a link', async () => {
    const user = userEvent.setup()
    const followed = vi.fn((event: Event) => event.preventDefault())
    page.querySelector('a')!.addEventListener('click', followed)

    await user.click(page.querySelector('a span')!)
    expect(followed).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Follow link' }))
    expect(followed).toHaveBeenCalledOnce()
  })

  it('refreshes the page after publishing', async () => {
    const user = userEvent.setup()
    await user.click(title())
    await user.type(screen.getByRole('textbox'), '!{Enter}')
    await user.click(screen.getByRole('button', { name: /^Review and publish/ }))
    await user.click(screen.getByRole('button', { name: 'Publish 1 change' }))
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
  })

  it('says how a collection is sorted, and lets the client take over', async () => {
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /Show all pages and content/ }))
    expect(screen.getByText(/Sorted automatically by date/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Actions for The first' }))
    expect(screen.queryByRole('menuitem', { name: 'Move down' })).toBeNull()
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'Arrange by hand' }))
    await user.click(screen.getByRole('button', { name: 'Actions for The first' }))
    await user.click(screen.getByRole('menuitem', { name: 'Move down' }))
    expect(session.getState().changes).toMatchObject([{ kind: 'item-reorder', order: ['second', 'first'] }])
  })
})

describe('mountEditor', () => {
  it('steps aside for the studio, which has a session of its own, and comes back after', () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}))
    const editor = mountEditor(bootConfig(), { pathname: '/', router })
    expect(document.getElementById(EDITOR_CONTAINER_ID)).toBeTruthy()
    editor.setPathname('/admin')
    expect(document.getElementById(EDITOR_CONTAINER_ID)).toBeNull()
    editor.setPathname('/about')
    expect(document.getElementById(EDITOR_CONTAINER_ID)).toBeTruthy()
    editor()
    vi.unstubAllGlobals()
    expect(document.getElementById(EDITOR_CONTAINER_ID)).toBeNull()
  })
})
