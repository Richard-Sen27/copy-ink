import { vi } from 'vitest'
import { ApiError, type EditorApi } from '../../src/editor/api.js'
import { createEditorSession, type EditorSession } from '../../src/editor/session/index.js'
import type { EditorBootConfig, PublishRequest, StudioCollection, StudioIndex } from '../../src/editor/types.js'
import { createMemoryStorage, type DraftStorage } from '../../src/ui/index.js'

const posts: Omit<StudioCollection, 'items'> = {
  name: 'posts',
  label: 'Blog posts',
  path: '_collections/posts',
  slugFrom: 'title',
  route: '/blog/[slug]',
  orderBy: { field: 'date', direction: 'desc' },
  manualOrder: false,
  fields: {
    title: { type: 'text', required: true },
    body: { type: 'richtext' },
    cover: { type: 'image' },
    gallery: { type: 'list', of: { type: 'image' } },
  },
}

export function bootConfig(patch: Partial<EditorBootConfig> = {}): EditorBootConfig {
  const { orderBy: _, manualOrder: __, ...collection } = posts
  return {
    apiPath: '/api/copy-ink',
    adminPath: '/admin',
    locales: ['en', 'de'],
    defaultLocale: 'en',
    locale: 'en',
    scope: '',
    user: { login: 'ada', name: 'Ada', email: null, avatarUrl: null },
    collections: [collection],
    mirrorBases: { en: 'content', de: 'content/de' },
    allowedHosts: [],
    maxUploadBytes: 1_000_000,
    baseSha: null,
    live: 'now',
    ...patch,
  }
}

export function studioIndex(locale = 'en'): StudioIndex {
  return {
    locale,
    sha: null,
    pages: [
      {
        scope: '',
        label: 'Home page',
        href: '/',
        fields: [
          { field: 'hero.title', label: 'Headline', schema: { type: 'text', maxLength: 40 }, value: 'Hello world', inherited: false, locked: false },
          { field: 'hero.image', label: 'Picture', schema: { type: 'image' }, value: { _type: 'image', src: 'old.png', alt: 'Old' }, inherited: false, locked: false },
          { field: 'intro', label: 'Introduction', schema: { type: 'richtext' }, value: 'Some **bold** text', inherited: locale === 'de', locked: false },
          { field: 'tags', label: 'Tags', schema: { type: 'list', of: { type: 'text' } }, value: ['one', 'two'], inherited: false, locked: false },
          { field: 'legal', label: 'Legal notice', schema: { type: 'text' }, value: 'Fixed', inherited: false, locked: true },
        ],
      },
    ],
    collections: [
      {
        ...posts,
        items: ['first', 'second'].map((slug) => ({
          slug,
          title: `The ${slug}`,
          status: 'live' as const,
          href: `/blog/${slug}`,
          order: null,
          values: { title: `The ${slug}`, body: 'Text' },
          inherited: [],
          locked: [],
          translated: true,
        })),
      },
    ],
  }
}

export interface FakeApi extends EditorApi {
  readonly sent: PublishRequest[]
}

export function fakeApi(patch: Partial<Record<keyof EditorApi, unknown>> = {}): FakeApi {
  const sent: PublishRequest[] = []
  return {
    sent,
    studio: vi.fn(async (locale: string) => studioIndex(locale)),
    publish: vi.fn(async (request: PublishRequest) => {
      sent.push(request)
      return { ok: true, commitSha: `sha-${sent.length}` }
    }),
    signOut: vi.fn(async () => ({ ok: true })),
    ...patch,
  } as unknown as FakeApi
}

export async function openSession(
  options: { api?: EditorApi; boot?: Partial<EditorBootConfig>; storage?: DraftStorage } = {},
): Promise<EditorSession> {
  const session = createEditorSession({
    boot: bootConfig(options.boot),
    api: options.api ?? fakeApi(),
    storage: options.storage ?? createMemoryStorage(),
    debounceMs: 0,
  })
  await vi.waitFor(() => {
    if (!session.getState().ready) throw new Error('not ready')
  })
  await session.loadIndex('en')
  return session
}

export const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

export const picture = (filename: string) => ({
  filename,
  base64: PNG,
  dataUrl: `data:image/png;base64,${PNG}`,
  width: 1,
  height: 1,
  bytes: 70,
})

export const staleBase = (conflicts: ConstructorParameters<typeof ApiError>[3]): ApiError =>
  new ApiError(409, 'Someone else changed this.', 'STALE_BASE', conflicts)
