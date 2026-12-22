// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../src/editor/api.js'
import { EditorSessionProvider, type EditorSession } from '../../src/editor/session/index.js'
import { App } from '../../src/studio/App.js'
import { mountStudio, STUDIO_ID } from '../../src/studio/mount.js'
import { UiRoot } from '../../src/ui/index.js'
import { bootConfig, fakeApi, openSession, studioIndex } from '../helpers/session.js'

const go = (hash: string): void => {
  window.location.hash = hash
  window.dispatchEvent(new Event('hashchange'))
}

beforeEach(() => go('#/'))
afterEach(() => {
  cleanup()
  sessionStorage.clear()
})

async function show(hash: string, options: Parameters<typeof openSession>[0] = {}): Promise<EditorSession> {
  go(hash)
  const session = await openSession(options)
  render(
    <EditorSessionProvider session={session}>
      <App session={session} boot={session.boot} returnTo="/" />
    </EditorSessionProvider>,
    { wrapper: UiRoot },
  )
  return session
}

const manual = () => ({
  studio: vi.fn(async (locale: string) => {
    const index = studioIndex(locale)
    return { ...index, collections: index.collections.map((entry) => ({ ...entry, manualOrder: true })) }
  }),
})

const rowNames = (): string[] =>
  [...document.querySelectorAll('tbody tr')].map((row) => row.getAttribute('data-slug') ?? '')

describe('finding and editing a text', () => {
  it('leads from the search to the field, and an edit there is a pending change', async () => {
    const user = userEvent.setup()
    const session = await show('#/')

    await user.type(screen.getByRole('searchbox', { name: 'Search all texts' }), 'hello')
    await user.click(await screen.findByRole('link', { name: /Hello world/ }))

    const field = await screen.findByLabelText('Headline')
    expect(window.location.hash).toBe('#/page?field=hero.title')
    await waitFor(() => expect(document.activeElement).toBe(field))

    await user.clear(field)
    await user.type(field, 'Hello there')
    expect(session.valueOf('', 'en', 'hero.title')).toBe('Hello there')
    expect(session.getState().count).toBe(1)
    expect(screen.getByRole('button', { name: /Review and publish/ }).hasAttribute('disabled')).toBe(false)

    const row = field.closest('.st-field') as HTMLElement
    await user.click(within(row).getByRole('button', { name: /undo/i }))
    expect(session.getState().count).toBe(0)
    expect((screen.getByLabelText('Headline') as HTMLInputElement).value).toBe('Hello world')
  })

  it('keeps the search in the address, and follows the address when that changes', async () => {
    await show('#/')
    const field = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search all texts' })
    await userEvent.type(field, 'hello')
    await waitFor(() => expect(window.location.hash).toBe('#/?q=hello'))

    await userEvent.click(screen.getAllByRole('link', { name: 'Overview' })[0]!)
    await waitFor(() => expect(field.value).toBe(''))
    expect(document.querySelector('.st-results')).toBeNull()
  })

  it('offers no input for a locked field, and edits a list like any other', async () => {
    await show('#/page')
    expect(await screen.findByText('Legal notice')).toBeTruthy()
    const legal = document.querySelector('[data-field="legal"]') ?? screen.getByText('Legal notice').closest('.st-field')
    expect(legal!.querySelector('input:not([disabled]):not([readonly]), textarea:not([disabled]):not([readonly])')).toBeNull()
    expect((screen.getAllByDisplayValue('one')[0] as HTMLInputElement).value).toBe('one')
  })
})

describe('a collection', () => {
  it('hides several entries at once and takes it back in one step', async () => {
    const user = userEvent.setup()
    const session = await show('#/collection/posts')

    await user.click(await screen.findByRole('checkbox', { name: 'Select all' }))
    await user.click(screen.getByRole('button', { name: 'Hide' }))
    expect(session.getState().changes.map((change) => change.kind)).toEqual(['item-draft', 'item-draft'])

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(session.getState().count).toBe(0)
  })

  it('deletes only what is listed, keeps the row in sight and lets it be restored', async () => {
    const user = userEvent.setup()
    const session = await show('#/collection/posts')

    await user.click(await screen.findByRole('checkbox', { name: 'Select all' }))
    await user.click(screen.getByRole('button', { name: 'Clear selection' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search in Blog posts' }), 'second')
    await waitFor(() => expect(rowNames()).toEqual(['second']))
    await user.click(screen.getByRole('checkbox', { name: 'Select all' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(session.getState().changes).toMatchObject([{ kind: 'item-delete', slug: 'second' }])
    expect(rowNames()).toEqual(['second'])

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(session.getState().count).toBe(0)
  })

  it('moves an entry with the arrow keys and keeps the handle in focus', async () => {
    const user = userEvent.setup()
    const session = await show('#/collection/posts', { api: fakeApi(manual()) })
    await waitFor(() => expect(rowNames()).toHaveLength(2))

    const [first, second] = rowNames()
    document.querySelector<HTMLElement>(`[data-slug="${first}"] [data-part="grip"]`)!.focus()
    await user.keyboard('{ArrowDown}')

    expect(rowNames()).toEqual([second, first])
    expect(session.getState().changes[0]?.kind).toBe('item-reorder')
    expect(document.activeElement?.closest('tr')?.getAttribute('data-slug')).toBe(first)
  })

  it('has no handles while the order is automatic', async () => {
    await show('#/collection/posts')
    await waitFor(() => expect(rowNames()).toHaveLength(2))
    expect(document.querySelector('[data-part="grip"]')).toBeNull()
  })

  it('says so when an address leads nowhere', async () => {
    await show('#/collection/posts/item/gone')
    expect(await screen.findByRole('heading', { name: 'This entry is not here' })).toBeTruthy()
  })
})

describe('when something is wrong', () => {
  it('offers another try when the content does not load', async () => {
    const studio = vi.fn().mockRejectedValue(new ApiError(500, 'x', 'UNKNOWN'))
    go('#/')
    const session = await openSession({ api: fakeApi({ studio }) }).catch(() => null)
    if (!session) throw new Error('the session has to open without the index')
    render(
      <EditorSessionProvider session={session}>
        <App session={session} boot={session.boot} returnTo="/" />
      </EditorSessionProvider>,
      { wrapper: UiRoot },
    )
    expect(await screen.findByText('The content could not be loaded')).toBeTruthy()
    studio.mockImplementation(async (locale: string) => studioIndex(locale))
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('searchbox', { name: 'Search all texts' })).toBeTruthy()
  })
})

describe('mountStudio', () => {
  it('keeps the page behind out of reach, and gives it back', async () => {
    document.body.innerHTML = '<header>Site</header>'
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(studioIndex())))
    const header = document.querySelector('header')!

    const unmount = mountStudio(bootConfig())
    expect(document.getElementById(STUDIO_ID)).not.toBeNull()
    expect(header.hasAttribute('inert')).toBe(true)
    // A second one would mean a second session on the same drafts.
    mountStudio(bootConfig())
    expect(document.querySelectorAll(`#${STUDIO_ID}`)).toHaveLength(1)

    unmount()
    expect(document.getElementById(STUDIO_ID)).toBeNull()
    expect(header.hasAttribute('inert')).toBe(false)
    expect(document.documentElement.style.overflow).toBe('')
    await new Promise((resolve) => setTimeout(resolve))
    vi.unstubAllGlobals()
  })
})
