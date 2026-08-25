import type { ResolvedCollection, ResolvedConfig } from '../config/resolve.js'
import { CopyInkError } from '../core/errors.js'
import type { ContentFs } from '../core/fs.js'
import type { ContentData } from '../core/path-expr.js'
import {
  contentWritePath,
  detectLocaleLayout,
  listScopes,
  localeRoot,
  mirrorDir,
  normaliseScope,
  resolveContentFile,
  type LocaleLayout,
  type ScopeEntry,
} from '../core/paths.js'
import { parseContent } from '../core/yaml.js'
import type { CollectionItem } from './collections.js'

export interface ScopeContent {
  readonly scope: string
  readonly locale: string
  readonly path: string
  readonly data: ContentData
}

export interface ContentStoreOptions {
  /** Project root; every path the store returns is relative to it. */
  readonly root: string
  readonly config: ResolvedConfig
  readonly fs: ContentFs
  /**
   * Content is baked into the deployment, so caching is safe in production and
   * unhelpful in `next dev`.
   */
  readonly cache?: boolean
}

function join(...parts: Array<string | undefined>): string {
  return parts.filter((p): p is string => !!p && p !== '').join('/')
}

const COLLECTIONS_DIR = '_collections'

export class ContentStore {
  readonly config: ResolvedConfig
  readonly root: string

  private readonly fs: ContentFs
  private readonly cacheEnabled: boolean
  private readonly fileCache = new Map<string, ContentData>()
  private layoutCache: LocaleLayout | null = null

  constructor(options: ContentStoreOptions) {
    this.config = options.config
    this.root = options.root.replace(/\/+$/g, '')
    this.fs = options.fs
    this.cacheEnabled = options.cache ?? process.env.NODE_ENV === 'production'
  }

  /** Absolute-ish path of the content root. */
  get contentRoot(): string {
    return join(this.root, this.config.contentDir)
  }

  get layout(): LocaleLayout {
    if (this.layoutCache === null) {
      this.layoutCache = detectLocaleLayout(this.fs, this.contentRoot, this.config.defaultLocale)
    }
    return this.layoutCache
  }

  /** Drops cached parses; used by the dev backend after a local write. */
  invalidate(): void {
    this.fileCache.clear()
    this.layoutCache = null
  }

  localeRoot(locale: string): string {
    return localeRoot(this.contentRoot, this.layout, locale, this.config.defaultLocale)
  }

  private parseFile(path: string): ContentData {
    const cached = this.fileCache.get(path)
    if (cached) return cached

    const data = parseContent(this.fs.readFile(path), path)
    if (this.cacheEnabled) this.fileCache.set(path, data)
    return data
  }

  assertLocale(locale: string): void {
    if (!this.config.locales.includes(locale)) {
      throw new CopyInkError('UNKNOWN_LOCALE', `Locale "${locale}" is not declared in config.`, {
        locale,
        locales: this.config.locales,
      })
    }
  }

  /** Reads one scope in one locale. Returns null when the file is absent. */
  read(scope: string, locale: string): ScopeContent | null {
    const normalised = normaliseScope(scope)
    const file = resolveContentFile(this.fs, this.localeRoot(locale), normalised)
    if (!file) return null

    return { scope: normalised, locale, path: file.path, data: this.parseFile(file.path) }
  }

  /**
   * Reads a scope, falling back to the default locale when `localeFallback` is
   * `default`. The returned `locale` is the one the data actually came from.
   */
  readWithFallback(scope: string, locale: string): ScopeContent | null {
    const direct = this.read(scope, locale)
    if (direct) return direct

    if (this.config.localeFallback !== 'default' || locale === this.config.defaultLocale) {
      return null
    }

    return this.read(scope, this.config.defaultLocale)
  }

  /**
   * Addressable page scopes for one locale. In root mode the default locale
   * lives at the content root, so the other locales' folders sit alongside the
   * pages and must not be walked as if they were routes.
   */
  listScopes(locale: string): ScopeEntry[] {
    const skipDirs = [COLLECTIONS_DIR]

    if (this.layout === 'root' && locale === this.config.defaultLocale) {
      skipDirs.push(...this.config.locales.filter((entry) => entry !== this.config.defaultLocale))
    }

    return listScopes(this.fs, this.localeRoot(locale), { skipDirs })
  }

  collection(name: string): ResolvedCollection {
    const collection = this.config.collections[name]
    if (!collection) {
      throw new CopyInkError('UNKNOWN_COLLECTION', `Collection "${name}" is not declared in config.`, {
        collection: name,
        known: Object.keys(this.config.collections),
      })
    }
    return collection
  }

  collectionDir(name: string, locale: string): string {
    return join(this.localeRoot(locale), this.collection(name).path)
  }

  /** Every item in a collection, unsorted and including drafts. */
  listCollectionItems(name: string, locale: string): CollectionItem[] {
    const collection = this.collection(name)
    const dir = this.collectionDir(name, locale)
    const out: CollectionItem[] = []

    for (const entry of this.fs.readdir(dir)) {
      const match = /^(.+)\.(ya?ml)$/.exec(entry)
      if (!match) continue

      const slug = match[1]!
      if (slug.startsWith('_')) continue

      const path = join(dir, entry)
      const data = this.parseFile(path)

      out.push({
        collection: collection.name,
        slug,
        locale,
        path,
        data,
        draft: data._draft === true,
        order: typeof data._order === 'number' ? data._order : null,
      })
    }

    return out
  }

  readCollectionItem(name: string, slug: string, locale: string): CollectionItem | null {
    return this.listCollectionItems(name, locale).find((item) => item.slug === slug) ?? null
  }

  /**
   * Reads an item, falling back to the default locale so an untranslated post
   * still renders rather than 404ing.
   */
  readCollectionItemWithFallback(name: string, slug: string, locale: string): CollectionItem | null {
    const direct = this.readCollectionItem(name, slug, locale)
    if (direct) return direct

    if (this.config.localeFallback !== 'default' || locale === this.config.defaultLocale) {
      return null
    }

    return this.readCollectionItem(name, slug, this.config.defaultLocale)
  }

  /** Public-relative image mirror directory for a scope. */
  mirrorFor(scope: string, locale: string): string {
    return mirrorDir(scope, locale, {
      imageMirror: this.config.imageMirror,
      layout: this.layout,
      defaultLocale: this.config.defaultLocale,
    })
  }

  /** Mirror directory for a collection item, which lives outside the route tree. */
  collectionMirrorFor(name: string, slug: string, locale: string): string {
    return this.mirrorFor(join(COLLECTIONS_DIR, this.collection(name).name, slug), locale)
  }

  imageExists(publicRelativePath: string): boolean {
    return this.fs.exists(join(this.root, this.config.publicDir, publicRelativePath))
  }

  /** Repo-relative path, i.e. what a commit addresses. */
  toRepoPath(path: string): string {
    return this.root === '' ? path : path.slice(this.root.length + 1)
  }

  publicPath(publicRelativePath: string): string {
    return join(this.root, this.config.publicDir, publicRelativePath)
  }

  /** Raw file text, so a dev's comments survive an edit. */
  readSourceAt(path: string): string | null {
    return this.fs.exists(path) ? this.fs.readFile(path) : null
  }

  /** Where a write for this scope lands, preferring an existing file. */
  writePathFor(scope: string, locale: string): string {
    return contentWritePath(this.fs, this.localeRoot(locale), normaliseScope(scope))
  }

  collectionItemPath(name: string, slug: string, locale: string): string {
    return join(this.collectionDir(name, locale), `${slug}.yml`)
  }

  /** Files inside a scope's image mirror, as public-relative paths. */
  listMirrorFiles(publicRelativeDir: string): string[] {
    const dir = this.publicPath(publicRelativeDir)
    if (!this.fs.isDirectory(dir)) return []
    return this.fs
      .readdir(dir)
      .filter((entry) => !this.fs.isDirectory(join(dir, entry)))
      .map((entry) => join(publicRelativeDir, entry))
  }
}
