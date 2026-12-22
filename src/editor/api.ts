import type {
  EditorCollection,
  PublishConflict,
  PublishRequest,
  PublishResult,
  StudioIndex,
} from './types.js'
import type { PublicSession } from '../server/session.js'

export interface ScopeContentResponse {
  readonly scope: string
  readonly locale: string
  readonly data: Record<string, unknown>
  readonly exists: boolean
  /** Dot paths in `data` that come from the default locale, not this one. */
  readonly inherited?: readonly string[]
}

export interface CollectionItemsResponse {
  readonly collection: EditorCollection
  readonly locale: string
  readonly items: ReadonlyArray<{
    readonly slug: string
    readonly draft: boolean
    readonly order: number | null
    readonly values: Record<string, unknown>
    /** False when the item exists only in the default locale so far. */
    readonly translated?: boolean
    /** Dot paths in `values` that come from the default locale. */
    readonly inherited?: readonly string[]
  }>
}

export interface SiteMapResponse {
  readonly locale: string
  readonly scopes: ReadonlyArray<{ readonly scope: string; readonly path: string }>
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string | undefined
  /** What changed underneath, when `code` is `STALE_BASE`. */
  readonly conflicts: readonly PublishConflict[]

  constructor(
    status: number,
    message: string,
    code?: string,
    conflicts: readonly PublishConflict[] = [],
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.conflicts = conflicts
  }
}

/** Thin fetch wrapper over copy-ink's route handler. */
export class EditorApi {
  constructor(
    private readonly apiPath: string,
    private readonly fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  ) {}

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await this.fetchImpl(`${this.apiPath}${path}`, {
      credentials: 'same-origin',
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(init?.headers ?? {}),
      },
    })

    const text = await response.text()
    const body: unknown = text === '' ? {} : JSON.parse(text)

    if (!response.ok) {
      const detail = body as {
        error?: string
        code?: string
        conflicts?: readonly PublishConflict[]
      }
      throw new ApiError(
        response.status,
        detail.error ?? response.statusText,
        detail.code,
        detail.conflicts,
      )
    }

    return body as T
  }

  session(): Promise<{ session: PublicSession | null }> {
    return this.request('/session')
  }

  content(scope: string, locale: string): Promise<ScopeContentResponse> {
    const query = new URLSearchParams({ scope, locale })
    return this.request(`/content?${query.toString()}`)
  }

  collectionItems(collection: string, locale: string): Promise<CollectionItemsResponse> {
    const query = new URLSearchParams({ collection, locale })
    return this.request(`/collections?${query.toString()}`)
  }

  siteMap(locale: string): Promise<SiteMapResponse> {
    const query = new URLSearchParams({ locale })
    return this.request(`/sitemap?${query.toString()}`)
  }

  /** Every page and collection with its values, for the one-place overview. */
  studio(locale: string): Promise<StudioIndex> {
    const query = new URLSearchParams({ locale })
    return this.request(`/studio?${query.toString()}`)
  }

  publish(request: PublishRequest): Promise<PublishResult> {
    return this.request('/publish', { method: 'POST', body: JSON.stringify(request) })
  }

  signOut(): Promise<{ ok: true }> {
    return this.request('/auth/signout', { method: 'POST' })
  }
}
