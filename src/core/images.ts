import { isPlainObject, isTypedNode, type TypedNode } from './path-expr.js'
import { mirrorUrl } from './paths.js'

export interface ImageNode extends TypedNode {
  readonly _type: 'image'
  readonly src: string
  readonly alt?: string
  readonly width?: number
  readonly height?: number
}

export function isImageNode(value: unknown): value is ImageNode {
  return isTypedNode(value) && value._type === 'image' && typeof value.src === 'string'
}

/** Every image node anywhere in a parsed document, lists included. */
export function collectImageNodes(data: unknown, out: ImageNode[] = []): ImageNode[] {
  if (Array.isArray(data)) {
    for (const entry of data) collectImageNodes(entry, out)
  } else if (isImageNode(data)) {
    out.push(data)
  } else if (isPlainObject(data)) {
    for (const value of Object.values(data)) collectImageNodes(value, out)
  }

  return out
}

/** `//cdn.example.com/a.png` starts with a slash but is no more local than the rest. */
const REMOTE = /^(?:https?:)?\/\//i

/** `next/image` refuses a protocol-relative URL outright, so it is given one. */
function absoluteSrc(src: string): string {
  return src.startsWith('//') ? `https:${src}` : src
}

export function isRemoteSrc(src: string): boolean {
  return REMOTE.test(src)
}

export function hostOf(src: string): string | null {
  try {
    return new URL(absoluteSrc(src)).hostname.toLowerCase()
  } catch {
    return null
  }
}

/**
 * `*.example.com` matches exactly one subdomain level, matching the semantics
 * of `next.config` remotePatterns rather than a broader glob.
 */
export function isAllowedHost(host: string, allowedHosts: readonly string[]): boolean {
  const target = host.toLowerCase()

  return allowedHosts.some((entry) => {
    const pattern = entry.toLowerCase()
    if (pattern === target) return true
    if (!pattern.startsWith('*.')) return false

    const suffix = pattern.slice(2)
    if (!target.endsWith(`.${suffix}`)) return false

    const label = target.slice(0, -(suffix.length + 1))
    return label !== '' && !label.includes('.')
  })
}

export interface ResolvedImage {
  readonly src: string
  readonly alt: string
  readonly width: number | null
  readonly height: number | null
  readonly remote: boolean
  /**
   * `false` when the source is remote but its host is not allowlisted — the
   * component renders a plain `<img unoptimized>` rather than throwing.
   */
  readonly optimised: boolean
  /** True when a locale's mirror had no override and the default was used. */
  readonly usedDefaultLocale: boolean
}

export interface ResolveImageOptions {
  readonly node: ImageNode
  /** Public-relative mirror directory for the current locale, e.g. `content/de/about`. */
  readonly mirror: string
  /** Public-relative mirror directory for the default locale. */
  readonly defaultMirror: string
  readonly allowedHosts: readonly string[]
  /**
   * Existence probe against the public directory, given a public-relative path.
   * Injected so resolution stays pure and testable.
   */
  readonly exists: (publicRelativePath: string) => boolean
}

/**
 * Resolves an image node's `src` to a URL. Relative sources resolve against the
 * locale's mirror and fall back to the default locale's, so a translator
 * overrides an image only where it actually differs.
 */
export function resolveImage(options: ResolveImageOptions): ResolvedImage {
  const { node, mirror, defaultMirror, allowedHosts, exists } = options

  const base = {
    alt: typeof node.alt === 'string' ? node.alt : '',
    width: typeof node.width === 'number' ? node.width : null,
    height: typeof node.height === 'number' ? node.height : null,
  }

  if (isRemoteSrc(node.src)) {
    const host = hostOf(node.src)
    return {
      ...base,
      src: absoluteSrc(node.src),
      remote: true,
      optimised: host !== null && isAllowedHost(host, allowedHosts),
      usedDefaultLocale: false,
    }
  }

  // A leading slash means the dev is addressing `public/` directly.
  if (node.src.startsWith('/')) {
    return { ...base, src: node.src, remote: false, optimised: true, usedDefaultLocale: false }
  }

  const localPath = `${mirror}/${node.src}`
  if (mirror === defaultMirror || exists(localPath)) {
    return {
      ...base,
      src: mirrorUrl(mirror, node.src),
      remote: false,
      optimised: true,
      usedDefaultLocale: false,
    }
  }

  return {
    ...base,
    src: mirrorUrl(defaultMirror, node.src),
    remote: false,
    optimised: true,
    usedDefaultLocale: true,
  }
}
