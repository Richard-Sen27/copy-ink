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
import { layerContent } from './layers.js'

export interface ScopeContent {
  readonly scope: string
  readonly locale: string
  readonly path: string
  readonly data: ContentData
}

/**
 * Content as a visitor sees it in one locale: `data` has the default locale
 * filling the gaps, `own` is only what the requested locale's file says. The
 * difference between the two is what is still untranslated.
 */
export interface LocalisedContent extends ScopeContent {
  readonly own: ContentData | null
}

export interface LocalisedItem extends CollectionItem {
  readonly own: ContentData | null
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
   * Reads a scope, filling whatever the locale has not translated from the
   * default locale when `localeFallback` is `default`. The returned `locale`
   * is the default one only when the requested locale has no file at all.
   */
  readWithFallback(scope: string, locale: string): LocalisedContent | null {
    const direct = this.read(scope, locale)
    const base = this.fallsBack(locale) ? this.read(scope, this.config.defaultLocale) : null

    if (!direct) return base && { ...base, own: null }

    return {
      ...direct,
      data: base ? layerContent(base.data, direct.data) : direct.data,
      own: direct.data,
    }
  }

  private fallsBack(locale: string): boolean {
    return this.config.localeFallback === 'default' && locale !== this.config.defaultLocale
  }

  /**
   * Addressable page scopes for one locale. In root mode the default locale
   * lives at the content root, so the other locales' folders sit alongside the
   * pages and must not be walked as if they were routes. Neither must a
   * collection kept outside `_collections`.
   */
  listScopes(locale: string): ScopeEntry[] {
    const skipDirs = [
      COLLECTIONS_DIR,
      ...Object.values(this.config.collections).map((collection) => collection.path),
    ]

    if (this.layout === 'root' && locale === this.config.defaultLocale) {
      skipDirs.push(...this.config.locales.filter((entry) => entry !== this.config.defaultLocale))
    }

    return listScopes(this.fs, this.localeRoot(locale), { skipDirs })
  }

  collection(name: string): ResolvedCollection {
    // Own keys only: `constructor` is on every object, and is not a collection.
    const collection = Object.hasOwn(this.config.collections, name)
      ? this.config.collections[name]
      : undefined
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

  /** The files behind a collection, without reading any of them. */
  listCollectionFiles(name: string, locale: string): Array<{ slug: string; path: string }> {
    const dir = this.collectionDir(name, locale)
    const out: Array<{ slug: string; path: string }> = []

    for (const entry of this.fs.readdir(dir)) {
      const slug = /^(.+)\.ya?ml$/.exec(entry)?.[1]
      if (!slug || slug.startsWith('_')) continue
      out.push({ slug, path: join(dir, entry) })
    }

    return out
  }

  private toItem(name: string, slug: string, locale: string, path: string, data: ContentData): CollectionItem {
    return {
      collection: name,
      slug,
      locale,
      path,
      data,
      draft: data._draft === true,
      order: typeof data._order === 'number' ? data._order : null,
    }
  }

  /** Every item in a collection, unsorted and including drafts. */
  listCollectionItems(name: string, locale: string): CollectionItem[] {
    return this.listCollectionFiles(name, locale).map(({ slug, path }) =>
      this.toItem(name, slug, locale, path, this.parseFile(path)),
    )
  }

  /**
   * Reads one item, and only that one — a page showing one post has no reason
   * to parse the other five hundred, or to fail because one of them is broken.
   * The slug is matched against the directory listing rather than joined into
   * a path, so nothing in a URL can address a file outside the collection.
   */
  readCollectionItem(name: string, slug: string, locale: string): CollectionItem | null {
    const file = this.listCollectionFiles(name, locale).find((entry) => entry.slug === slug)
    return file ? this.toItem(name, slug, locale, file.path, this.parseFile(file.path)) : null
  }

  private layerItem(direct: CollectionItem | null, base: CollectionItem | null): LocalisedItem | null {
    if (!direct) return base && { ...base, own: null }
    if (!base) return { ...direct, own: direct.data }

    const data = layerContent(base.data, direct.data)
    return { ...this.toItem(direct.collection, direct.slug, direct.locale, direct.path, data), own: direct.data }
  }

  /**
   * Reads an item, filling what is untranslated from the default locale so a
   * post without a translation still renders rather than 404ing.
   */
  readCollectionItemWithFallback(name: string, slug: string, locale: string): LocalisedItem | null {
    return this.layerItem(
      this.readCollectionItem(name, slug, locale),
      this.fallsBack(locale) ? this.readCollectionItem(name, slug, this.config.defaultLocale) : null,
    )
  }

  /** Every item visible in a locale: its own, plus those not translated yet. */
  listCollectionItemsWithFallback(name: string, locale: string): LocalisedItem[] {
    const own = new Map(this.listCollectionItems(name, locale).map((item) => [item.slug, item]))
    const base = new Map(
      (this.fallsBack(locale) ? this.listCollectionItems(name, this.config.defaultLocale) : []).map(
        (item) => [item.slug, item],
      ),
    )

    return [...new Set([...base.keys(), ...own.keys()])].map(
      (slug) => this.layerItem(own.get(slug) ?? null, base.get(slug) ?? null)!,
    )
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

  /** An item's file, preferring one that exists under the `.yaml` spelling. */
  collectionItemPath(name: string, slug: string, locale: string): string {
    const dir = this.collectionDir(name, locale)
    const path = join(dir, `${slug}.yml`)
    const alternative = join(dir, `${slug}.yaml`)
    return !this.fs.exists(path) && this.fs.exists(alternative) ? alternative : path
  }

  /** The collection item a scope addresses, or null when it is a page. */
  itemForScope(scope: string): { readonly collection: string; readonly slug: string } | null {
    for (const collection of Object.values(this.config.collections)) {
      if (!scope.startsWith(`${collection.path}/`)) continue
      const slug = scope.slice(collection.path.length + 1)
      if (slug !== '' && !slug.includes('/')) return { collection: collection.name, slug }
    }
    return null
  }

  isDirectory(path: string): boolean {
    return this.fs.isDirectory(path)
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
