// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EditorApi } from '../../src/editor/api.js'
import { ContentPanel, type ContentPanelProps } from '../../src/editor/ContentPanel.js'
import type { EditorCollection } from '../../src/editor/types.js'

const posts: EditorCollection = {
  name: 'posts',
  label: 'Blog posts',
  slugFrom: 'title',
  route: '/blog/[slug]',
  fields: { title: { type: 'text', required: true } },
}

const SCOPES = ['', 'about', 'about/team', 'blog', '_global']

const ITEMS = [
  { slug: 'first-post', draft: false, order: null, values: { title: 'First post' } },
  { slug: 'second-post', draft: true, order: null, values: { title: 'Second post' } },
]

function makeApi(): EditorApi {
  const impl = (async (input: string) => {
    const body = input.startsWith('/api/copy-ink/sitemap')
      ? { locale: 'en', scopes: SCOPES.map((scope) => ({ scope, path: `content/${scope}` })) }
      : {
          locale: 'en',
          collection: posts,
          items: ITEMS,
        }

    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as unknown as typeof fetch

  return new EditorApi('/api/copy-ink', impl)
}

function renderPanel(over: Partial<ContentPanelProps> = {}): { navigate: ReturnType<typeof vi.fn> } {
  const navigate = vi.fn()

  render(
    <ContentPanel
      api={makeApi()}
      collections={[posts]}
      locale="en"
      defaultLocale="en"
      scope="about"
      pendingSlugs={[]}
      onCreate={vi.fn()}
      onDelete={vi.fn()}
      onToggleDraft={vi.fn()}
      draftOverride={() => null}
      onReorder={vi.fn()}
      onNavigate={navigate}
      onClose={vi.fn()}
      {...over}
    />,
  )

  return { navigate }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('ContentPanel pages', () => {
  it('shows the page tree, root included, without the global scope', async () => {
    renderPanel()

    expect(await screen.findByRole('button', { name: '/' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'about' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'team' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '_global' })).toBeNull()
  })

  it('marks the page being edited', async () => {
    renderPanel()

    const current = await screen.findByRole('button', { name: 'about' })
    expect(current.getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('button', { name: 'blog' }).getAttribute('aria-current')).toBeNull()
  })

  it('navigates to a page', async () => {
    const user = userEvent.setup()
    const { navigate } = renderPanel()

    await user.click(await screen.findByRole('button', { name: 'team' }))
    expect(navigate).toHaveBeenCalledWith('/about/team')
  })

  it('prefixes a non-default locale', async () => {
    const user = userEvent.setup()
    const { navigate } = renderPanel({ locale: 'de' })

    await user.click(await screen.findByRole('button', { name: 'blog' }))
    expect(navigate).toHaveBeenCalledWith('/de/blog')
  })
})

describe('ContentPanel collections', () => {
  it('lists the first collection’s items alongside the pages', async () => {
    renderPanel()

    expect(await screen.findByText('First post')).toBeTruthy()
    expect(screen.getByText('Second post')).toBeTruthy()
    expect(screen.getByText('draft')).toBeTruthy()
  })

  it('opens the page that renders an item — the thing it could not do before', async () => {
    const user = userEvent.setup()
    const { navigate } = renderPanel()

    await user.click(await screen.findByRole('button', { name: 'Open first-post' }))
    expect(navigate).toHaveBeenCalledWith('/blog/first-post')
  })

  it('offers no Open when nothing says which route renders the items', async () => {
    renderPanel({ collections: [{ ...posts, route: null }] })

    await screen.findByText('First post')
    expect(screen.queryByRole('button', { name: 'Open first-post' })).toBeNull()
    expect(screen.getByText(/which route renders these/)).toBeTruthy()
  })

  it('keeps the manage actions on every row', async () => {
    const toggle = vi.fn()
    const user = userEvent.setup()
    renderPanel({ onToggleDraft: toggle })

    await screen.findByText('First post')
    await user.click(screen.getAllByRole('button', { name: 'Hide' })[0]!)

    expect(toggle).toHaveBeenCalledWith('posts', 'first-post', true)
  })

  it('says so when a site has no collections', async () => {
    renderPanel({ collections: [] })

    expect(await screen.findByText(/No collections are configured/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'New item' })).toHaveProperty('disabled', true)
  })
})

describe('ContentPanel filter', () => {
  it('narrows pages and items together', async () => {
    const user = userEvent.setup()
    renderPanel()

    await screen.findByText('First post')
    await user.type(screen.getByLabelText('Filter pages and items'), 'first')

    await waitFor(() => expect(screen.queryByText('Second post')).toBeNull())
    expect(screen.getByText('First post')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'about' })).toBeNull()
  })

  it('matches a page by its full path, not just its last segment', async () => {
    const user = userEvent.setup()
    renderPanel()

    await screen.findByRole('button', { name: 'team' })
    await user.type(screen.getByLabelText('Filter pages and items'), 'about/')

    await waitFor(() => expect(screen.queryByRole('button', { name: 'blog' })).toBeNull())
    expect(screen.getByRole('button', { name: 'team' })).toBeTruthy()
  })

  it('disables reordering while filtered, since the order shown is partial', async () => {
    const user = userEvent.setup()
    renderPanel()

    await screen.findByText('First post')
    await user.type(screen.getByLabelText('Filter pages and items'), 'first')

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Move first-post down' })).toHaveProperty(
        'disabled',
        true,
      ),
    )
  })
})

describe('ContentPanel item creation', () => {
  it('hands over to the item form and back', async () => {
    const create = vi.fn()
    const user = userEvent.setup()
    renderPanel({ onCreate: create })

    await screen.findByText('First post')
    await user.click(screen.getByRole('button', { name: 'New item' }))

    const form = await screen.findByRole('dialog', { name: /New/ })
    await user.type(within(form).getByLabelText(/Title/), 'Third post')
    await user.click(within(form).getByRole('button', { name: 'Create' }))

    expect(create).toHaveBeenCalledWith('posts', expect.objectContaining({ slug: 'third-post' }))
  })
})
