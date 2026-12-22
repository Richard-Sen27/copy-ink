import type { ImageNode } from '../../core/images.js'
import { readImageFile, validateRemoteUrl, validateUpload, type UploadedImage } from '../../editor/upload.js'
import { copy } from '../copy.js'

/** What the file picker offers. Leaving out HEIC makes iOS convert to JPEG. */
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/avif,image/gif'

export type ImageOutcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly problem: string }

const fail = (problem: string): { ok: false; problem: string } => ({ ok: false, problem })

function limitText(bytes: number): string {
  const megabytes = bytes / (1024 * 1024)
  return megabytes >= 1 ? `${Math.round(megabytes * 10) / 10} MB` : `${Math.round(bytes / 1024)} KB`
}

/** FNV-1a. Only has to tell pictures apart, not withstand anyone. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193)
  }
  return (hash >>> 0).toString(36).padStart(7, '0')
}

/**
 * Every phone names its pictures IMG_0001. Two of them on one page would share
 * a file, and a replaced one would keep showing from caches, so the name
 * carries a fingerprint of the content.
 */
export function uniqueFilename(filename: string, base64: string): string {
  const dot = filename.lastIndexOf('.')
  return `${filename.slice(0, dot)}-${fingerprint(base64)}${filename.slice(dot)}`
}

export async function readUpload(file: File, maxUploadBytes: number): Promise<ImageOutcome<UploadedImage>> {
  if (validateUpload(file, { maxUploadBytes })) {
    return fail(file.size > maxUploadBytes ? copy.image.tooLarge(limitText(maxUploadBytes)) : copy.image.wrongType)
  }

  try {
    const upload = await readImageFile(file)
    return { ok: true, value: { ...upload, filename: uniqueFilename(upload.filename, upload.base64) } }
  } catch {
    return fail(copy.image.unreadable)
  }
}

function measure(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = reject
    image.src = url
  })
}

/** Checks a pasted address by loading it: the site needs the picture's size anyway. */
export async function readRemote(
  input: string,
  allowedHosts: readonly string[],
): Promise<ImageOutcome<Pick<ImageNode, 'src' | 'width' | 'height'>>> {
  const src = input.trim()
  if (!/^https?:\/\/[^\s/]+/i.test(src) || !URL.canParse(src)) return fail(copy.image.badAddress)
  if (validateRemoteUrl(src, allowedHosts)) return fail(copy.image.blockedAddress(allowedHosts.join(', ')))

  try {
    return { ok: true, value: { src, ...(await measure(src)) } }
  } catch {
    return fail(copy.image.addressFailed)
  }
}
