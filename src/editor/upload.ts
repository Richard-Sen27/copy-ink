import { hostOf, isAllowedHost, isRemoteSrc } from '../core/images.js'
import { slugify } from '../core/slug.js'

export interface UploadedImage {
  readonly filename: string
  readonly base64: string
  readonly dataUrl: string
  readonly width: number
  readonly height: number
  readonly bytes: number
}

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif'])
const EXTENSION_FOR: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Reduces an arbitrary upload name to something safe to commit. */
export function safeFilename(name: string, type?: string): string {
  const dot = name.lastIndexOf('.')
  const rawBase = dot > 0 ? name.slice(0, dot) : name
  const rawExt = dot > 0 ? name.slice(dot + 1) : ''

  const base = slugify(rawBase).slice(0, 60).replace(/-+$/g, '') || 'image'

  const extension =
    (/^[a-z0-9]{1,5}$/i.test(rawExt) ? rawExt.toLowerCase() : '') ||
    (type ? EXTENSION_FOR[type] : undefined) ||
    'png'

  return `${base}.${extension}`
}

export interface UploadCandidate {
  readonly name: string
  readonly size: number
  readonly type: string
}

/** Returns a message to show the client, or null when the file is acceptable. */
export function validateUpload(
  file: UploadCandidate,
  options: { maxUploadBytes: number },
): string | null {
  if (!ALLOWED_TYPES.has(file.type)) {
    return `${file.type || 'That file'} is not a supported image. Use PNG, JPEG, WebP, AVIF or GIF.`
  }

  if (file.size > options.maxUploadBytes) {
    return `That image is ${formatBytes(file.size)}; the limit is ${formatBytes(options.maxUploadBytes)}.`
  }

  return null
}

/**
 * Remote sources are checked at paste time. Auto-allowing arbitrary hosts would
 * turn the image optimizer into an open proxy anyone could use to fetch and
 * cache images on the site's bandwidth.
 */
export function validateRemoteUrl(url: string, allowedHosts: readonly string[]): string | null {
  const trimmed = url.trim()
  if (trimmed === '') return 'Enter an image URL.'

  if (!isRemoteSrc(trimmed)) {
    return 'Enter a full https:// URL, or upload a file instead.'
  }

  const host = hostOf(trimmed)
  if (!host) return 'That does not look like a valid URL.'

  if (!isAllowedHost(host, allowedHosts)) {
    return allowedHosts.length === 0
      ? `Images from ${host} are not allowed. Ask your developer to add it to images.allowedHosts.`
      : `Images from ${host} are not allowed. Permitted hosts: ${allowedHosts.join(', ')}.`
  }

  return null
}

/** Reads a picked file and captures the dimensions `next/image` requires. */
export async function readImageFile(file: File): Promise<UploadedImage> {
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)

  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]!)
  const base64 = btoa(binary)
  const dataUrl = `data:${file.type};base64,${base64}`

  const { width, height } = await measureImage(dataUrl)

  return {
    filename: safeFilename(file.name, file.type),
    base64,
    dataUrl,
    width,
    height,
    bytes: file.size,
  }
}

function measureImage(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = () => reject(new Error('That file could not be read as an image.'))
    image.src = dataUrl
  })
}
