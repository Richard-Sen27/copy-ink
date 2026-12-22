// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Changeset } from '../../src/editor/changeset.js'
import { EditorApi } from '../../src/editor/api.js'
import { EditorRoot } from '../../src/editor/EditorRoot.js'
import type { EditorBootConfig } from '../../src/editor/types.js'

const boot: EditorBootConfig = {
  apiPath: '/api/copy-ink',
  adminPath: '/admin',
  locales: ['en', 'de'],
  defaultLocale: 'en',
  locale: 'en',
  scope: 'about',
  user: { login: 'jane', name: 'Jane Client', email: 'jane@example.com', avatarUrl: null },
  collections: [
    {
      name: 'posts',
      label: 'Blog posts',
      slugFrom: 'title',
      route: '/blog/[slug]',
      fields: { title: { type: 'text', required: true }, body: { type: 'richtext' } },
    },
  ],
  mirrorBases: { en: 'content', de: 'content/de' },
  allowedHosts: ['cdn.example.com'],
  maxUploadBytes: 1024 * 1024,
  baseSha: 'base-sha',
}

const CONTENT = { heroTitle: 'About us', body: 'A **post**.' }

interface Routes {
  publish?: { status: number; body: unknown }
}

function makeApi(routes: Routes = {}): { api: EditorApi; calls: Request[] } {
  const calls: Request[] = []

  const impl = (async (input: string, init?: RequestInit) => {
    calls.push(new Request(`http://test${input}`, init))

    if (input.startsWith('/api/copy-ink/content')) {
      return new Response(
        JSON.stringify({ scope: 'about', locale: 'en', data: CONTENT, exists: true }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }

    if (input.startsWith('/api/copy-ink/publish')) {
      const route = routes.publish ?? { status: 200, body: { ok: true, commitSha: 'abc' } }
      return new Response(JSON.stringify(route.body), {
        status: route.status,
        headers: { 'content-type': 'application/json' },
      })
    }

    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch

  return { api: new EditorApi('/api/copy-ink', impl), calls }
}

function addAnchor(over: Record<string, string> = {}, text = 'About us'): HTMLElement {
  const element = document.createElement('span')
  const attributes = {
    'data-copy-field': 'heroTitle',
    'data-copy-scope': 'about',
    'data-copy-locale': 'en',
    'data-copy-kind': 'text',
    'data-copy-mirror': 'content/about',
    ...over,
  }
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
  element.textContent = text
  document.body.appendChild(element)
  return element
}

beforeEach(() => {
  document.body.innerHTML = ''
  window.sessionStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('EditorRoot toolbar', () => {
  it('starts with no changes and Publish disabled', () => {
    const { api } = makeApi()
    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)

    expect(screen.getByText('0 changes')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Publish' })).toHaveProperty('disabled', true)
  })

  it('marks the body so editor chrome applies', () => {
    const { api } = makeApi()
    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)
    expect(document.body.getAttribute('data-copy-ink-editing')).toBe('true')
  })

  it('offers a locale switcher when several locales exist', () => {
    const { api } = makeApi()
    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)
    expect(screen.getByLabelText('Locale')).toBeTruthy()
  })

  it('labels the content button with the page you are on', () => {
    const { api } = makeApi()
    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)

    expect(screen.getByRole('button', { name: 'Pages and collections' }).textContent).toBe('/about')
  })

  it('opens pages and collections together, in one panel', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)

    await user.click(screen.getByRole('button', { name: 'Pages and collections' }))
    expect(await screen.findByRole('dialog', { name: 'Content' })).toBeTruthy()
  })
})

describe('EditorRoot modes', () => {
  it('starts in edit mode', () => {
    const { api } = makeApi()
    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)

    expect(screen.getByRole('button', { name: 'Edit' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('leaves the page alone in view mode', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    const anchor = addAnchor()

    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)
    await user.click(screen.getByRole('button', { name: 'View' }))

    expect(document.body.getAttribute('data-copy-ink-editing')).toBeNull()

    await user.click(anchor)
    expect(screen.queryByLabelText('heroTitle')).toBeNull()
  })

  it('lets a click reach a link in view mode', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()

    const link = document.createElement('a')
    link.href = '#next'
    document.body.appendChild(link)
    link.appendChild(addAnchor())

    let prevented: boolean | null = null
    document.addEventListener('click', (event) => {
      prevented = event.defaultPrevented
    })

    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)
    await user.click(screen.getByRole('button', { name: 'View' }))
    await user.click(link.firstElementChild!)

    expect(prevented).toBe(false)
  })

  it('goes back to editing on demand', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()

    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)
    await user.click(screen.getByRole('button', { name: 'View' }))
    await user.click(screen.getByRole('button', { name: 'Edit' }))

    expect(document.body.getAttribute('data-copy-ink-editing')).toBe('true')

    await user.click(addAnchor())
    expect(await screen.findByLabelText('heroTitle')).toBeTruthy()
  })

  it('remembers the mode across a navigation', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()

    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)
    await user.click(screen.getByRole('button', { name: 'View' }))

    cleanup()
    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)

    expect(screen.getByRole('button', { name: 'View' }).getAttribute('aria-pressed')).toBe('true')
    expect(document.body.getAttribute('data-copy-ink-editing')).toBeNull()
  })
})

describe('EditorRoot link following', () => {
  function linkedAnchor(): HTMLElement {
    const link = document.createElement('a')
    link.href = '#next'
    document.body.appendChild(link)
    link.appendChild(addAnchor())
    return link.firstElementChild as HTMLElement
  }

  /**
   * The editor swallows a click it claims, stopping propagation in the capture
   * phase — so a bubble-phase listener firing at all is the proof that the
   * click reached the page, and `defaultPrevented` proves the link still works.
   */
  function watchClick(): () => { reached: boolean; prevented: boolean } {
    let seen: MouseEvent | null = null
    document.addEventListener('click', (event) => {
      seen = event as MouseEvent
    })

    return () => ({ reached: seen !== null, prevented: seen?.defaultPrevented ?? false })
  }

  it('hands a ⌘-click to the page instead of opening the field', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    const anchor = linkedAnchor()
    const clicks = watchClick()

    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)

    await user.keyboard('{Meta>}')
    await user.click(anchor)
    await user.keyboard('{/Meta}')

    expect(clicks()).toEqual({ reached: true, prevented: false })
    expect(screen.queryByLabelText('heroTitle')).toBeNull()
  })

  it('still claims an ordinary click on the same link', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    const anchor = linkedAnchor()
    const clicks = watchClick()

    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)
    await user.click(anchor)

    expect(await screen.findByLabelText('heroTitle')).toBeTruthy()
    expect(clicks().reached).toBe(false)
  })

  it('marks the page while the modifier is held, and unmarks it after', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()

    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)

    await user.keyboard('{Meta>}')
    expect(document.body.getAttribute('data-copy-ink-follow')).toBe('true')

    await user.keyboard('{/Meta}')
    expect(document.body.getAttribute('data-copy-ink-follow')).toBeNull()
  })
})

describe('EditorRoot editing', () => {
  it('opens a popover showing the field’s current value', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    const anchor = addAnchor()

    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)
    await user.click(anchor)

    const input = await screen.findByLabelText('heroTitle')
    expect((input as HTMLInputElement).value).toBe('About us')
  })

  it('records the edit and updates the page in place', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    const changeset = new Changeset()
    const anchor = addAnchor()

    render(<EditorRoot boot={boot} changeset={changeset} api={api} />)
    await user.click(anchor)

    const input = await screen.findByLabelText('heroTitle')
    await user.clear(input)
    await user.type(input, 'About the team')
    await user.click(screen.getByRole('button', { name: 'Done' }))

    await waitFor(() => expect(changeset.size).toBe(1))

    expect(changeset.getField('about', 'en', 'heroTitle')).toMatchObject({
      before: 'About us',
      after: 'About the team',
    })
    expect(anchor.textContent).toBe('About the team')
    expect(anchor.getAttribute('data-ci-dirty')).toBe('true')
    expect(screen.getByText('1 change')).toBeTruthy()
  })

  it('drops the change when the value is edited back', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    const changeset = new Changeset()
    const anchor = addAnchor()

    render(<EditorRoot boot={boot} changeset={changeset} api={api} />)
    await user.click(anchor)

    const input = await screen.findByLabelText('heroTitle')
    await user.clear(input)
    await user.type(input, 'About us')
    await user.click(screen.getByRole('button', { name: 'Done' }))

    await waitFor(() => expect(changeset.size).toBe(0))
  })

  it('closes on Escape without recording anything', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    const changeset = new Changeset()

    render(<EditorRoot boot={boot} changeset={changeset} api={api} />)
    await user.click(addAnchor())

    await screen.findByLabelText('heroTitle')
    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByLabelText('heroTitle')).toBeNull())
    expect(changeset.size).toBe(0)
  })

  it('refuses to save a locked field', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()

    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)
    await user.click(addAnchor({ 'data-copy-locked': 'true' }))

    await screen.findByText(/locked by your developer/)
    expect(screen.getByRole('button', { name: 'Done' })).toHaveProperty('disabled', true)
  })

  it('uses a textarea for rich text and explains the syntax', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()

    render(<EditorRoot boot={boot} changeset={new Changeset()} api={api} />)
    await user.click(addAnchor({ 'data-copy-field': 'body', 'data-copy-kind': 'rich' }, 'A post.'))

    const textarea = await screen.findByLabelText('body')
    expect(textarea.tagName).toBe('TEXTAREA')
    expect((textarea as HTMLTextAreaElement).value).toBe('A **post**.')
    expect(screen.getByText(/Markdown/)).toBeTruthy()
  })
})

describe('EditorRoot publishing', () => {
  async function editOnce(changeset: Changeset, api: EditorApi): Promise<void> {
    const user = userEvent.setup()
    const anchor = addAnchor()
    render(<EditorRoot boot={boot} changeset={changeset} api={api} />)

    await user.click(anchor)
    const input = await screen.findByLabelText('heroTitle')
    await user.clear(input)
    await user.type(input, 'Changed')
    await user.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(changeset.size).toBe(1))
  }

  it('sends the changeset with the base commit and reports the deploy delay', async () => {
    const user = userEvent.setup()
    const { api, calls } = makeApi()
    const changeset = new Changeset()

    await editOnce(changeset, api)
    await user.click(screen.getByRole('button', { name: 'Publish' }))

    await screen.findByText('Published — live in about 2 minutes.')

    const publishCall = calls.find((call) => call.url.includes('/publish'))
    const body = JSON.parse(await publishCall!.text())
    expect(body.baseSha).toBe('base-sha')
    expect(body.changes).toHaveLength(1)
    expect(changeset.isEmpty).toBe(true)
  })

  it('builds the next publish on the one before it', async () => {
    const user = userEvent.setup()
    const { api, calls } = makeApi()
    const changeset = new Changeset()

    await editOnce(changeset, api)
    await user.click(screen.getByRole('button', { name: 'Publish' }))
    await screen.findByText('Published — live in about 2 minutes.')

    await user.click(document.querySelector('[data-copy-field]')!)
    const input = await screen.findByLabelText('heroTitle')
    await user.type(input, ' again')
    await user.click(screen.getByRole('button', { name: 'Done' }))
    await user.click(screen.getByRole('button', { name: 'Publish' }))
    await waitFor(() => expect(calls.filter((call) => call.url.includes('/publish'))).toHaveLength(2))

    const last = calls.filter((call) => call.url.includes('/publish')).at(-1)!
    expect(JSON.parse(await last.text()).baseSha).toBe('abc')
    // The value being edited was read again, not remembered from before.
    expect(calls.filter((call) => call.url.includes('/content'))).toHaveLength(2)
  })

  it('clears the dirty markers after publishing', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    const changeset = new Changeset()

    await editOnce(changeset, api)
    await user.click(screen.getByRole('button', { name: 'Publish' }))

    await screen.findByText('Published — live in about 2 minutes.')
    expect(document.querySelectorAll('[data-ci-dirty]')).toHaveLength(0)
  })

  it('explains a stale base rather than merging', async () => {
    const user = userEvent.setup()
    const { api } = makeApi({
      publish: { status: 409, body: { ok: false, error: 'moved', code: 'STALE_BASE' } },
    })
    const changeset = new Changeset()

    await editOnce(changeset, api)
    await user.click(screen.getByRole('button', { name: 'Publish' }))

    await screen.findByText(/Someone else changed this page/)
    expect(changeset.size).toBe(1)
  })

  it('shows a diff preview before publishing', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    const changeset = new Changeset()

    await editOnce(changeset, api)
    await user.click(screen.getByRole('button', { name: '1 change' }))

    const dialog = await screen.findByRole('dialog', { name: 'Review changes' })
    const panel = within(dialog)

    // The page itself already shows the new value, so scope to the preview.
    expect(panel.getByText('About us')).toBeTruthy()
    expect(panel.getByText('Changed')).toBeTruthy()
    expect(panel.getByText(/about two minutes/)).toBeTruthy()
  })
})
