import type { ReactNode } from 'react'
import { renderToReadableStream } from 'react-dom/server'
import type { CopyInkConfig } from '../../src/config/index.js'
import { memoryFs } from '../../src/core/fs.js'
import { resetRuntime, setupCopyInk, type CopyInkRuntime } from '../../src/server/runtime.js'
import { MemorySessionStore } from '../../src/server/session.js'
import type { EditorSession, SessionStore } from '../../src/server/session.js'

export const testUser = {
  login: 'jane',
  name: 'Jane Client',
  email: 'jane@example.com',
  avatarUrl: null,
}

export const testSession: EditorSession = {
  id: 'session-1',
  user: testUser,
  token: 'gh-token',
  createdAt: 0,
  expiresAt: Number.MAX_SAFE_INTEGER,
}

export const baseConfig: CopyInkConfig = {
  contentDir: 'content',
  defaultLocale: 'en',
  locales: ['en', 'de'],
  backend: { type: 'local' },
  auth: { provider: 'github', allowlist: ['jane@example.com'] },
  images: { allowedHosts: ['cdn.example.com'] },
  collections: {
    posts: {
      label: 'Blog posts',
      path: '_collections/posts',
      slugFrom: 'title',
      orderBy: { field: 'date', direction: 'desc' },
      fields: {
        title: { type: 'text', required: true },
        date: { type: 'date', required: true },
        cover: { type: 'image' },
        body: { type: 'richtext' },
        status: { type: 'select', options: ['draft', 'live'], editable: false },
      },
    },
  },
}

export interface TestRuntimeOptions {
  readonly files?: Record<string, string>
  readonly config?: CopyInkConfig
  readonly path?: string
  readonly editing?: boolean
  readonly sessions?: SessionStore
}

export const defaultFiles: Record<string, string> = {
  'site/content/_index.yml': 'heroTitle: "Hello!"\nhero:\n  subtitle: "We make things."\n',
  'site/content/contact.yml':
    'heroTitle: "Contact"\n_locked:\n  - legalNotice\nlegalNotice: "All rights reserved."\n',
  'site/content/about/_index.yml':
    'heroTitle: "About us"\naboutImg:\n  _type: image\n  src: "hero.png"\n  alt: "The team"\n  width: 1200\n  height: 800\nremoteImg:\n  _type: image\n  src: "https://cdn.example.com/a.png"\n  alt: "CDN"\n  width: 100\n  height: 50\nblockedImg:\n  _type: image\n  src: "https://evil.example.org/a.png"\n  alt: "Blocked"\n  width: 100\n  height: 50\n',
  'site/content/_global.yml': 'companyName: "Acme Ltd"\n',
  'site/content/de/_index.yml': 'heroTitle: "Hallo!"\n',
  'site/content/_collections/posts/hello-world.yml':
    'title: "Hello world"\ndate: "2026-01-02"\nbody: |\n  A first **post**.\ncover:\n  _type: image\n  src: "cover.png"\n  alt: "Cover"\n  width: 800\n  height: 600\nstatus: "live"\n',
  'site/content/_collections/posts/second.yml':
    'title: "Second post"\ndate: "2026-02-02"\nbody: "More."\n',
  'site/content/_collections/posts/hidden.yml':
    'title: "Hidden"\ndate: "2026-03-02"\n_draft: true\n',
  'site/public/content/about/hero.png': 'binary',
  'site/public/content/_collections/posts/hello-world/cover.png': 'binary',
}

export function createTestRuntime(options: TestRuntimeOptions = {}): CopyInkRuntime {
  resetRuntime()

  return setupCopyInk(options.config ?? baseConfig, {
    // Each test gets its own store; the default is shared across the process.
    sessions: options.sessions ?? new MemorySessionStore({ isolate: true }),
    root: 'site',
    fs: memoryFs({ ...defaultFiles, ...options.files }),
    cache: false,
    requestPath: async () => options.path ?? '/',
    editorSession: async () => (options.editing ? testSession : null),
  })
}

export async function render(node: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(node, {
    onError: (error) => {
      throw error
    },
  })
  return stripSeparators(await new Response(stream).text())
}

/**
 * React emits `<!-- -->` between adjacent text nodes so hydration can find
 * their boundaries. It is inherent to any component that returns a string, and
 * being a comment it cannot affect layout or CSS — so tests ignore it.
 */
export function stripSeparators(html: string): string {
  return html.replace(/<!-- -->/g, '')
}

/** Raw SSR output, separators intact. */
export async function renderRaw(node: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(node, {
    onError: (error) => {
      throw error
    },
  })
  return await new Response(stream).text()
}
