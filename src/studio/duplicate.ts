import type { EditorSession } from '../editor/session/index.js'
import { isRecord, type FieldValue } from '../core/fields.js'
import { isImageNode, isRemoteSrc } from '../core/images.js'
import { uniqueSlug } from '../core/slug.js'
import type { UploadedImage } from '../ui/index.js'
import { itemScope, type CollectionView, type Row } from './model.js'
import { duplicateValues } from './table.js'

export interface Duplicate {
  readonly slug: string
  /** Fields the copy starts without, by the names a client knows. */
  readonly skipped: readonly string[]
  readonly undo: () => void
}

/** A file that belongs to one entry has to be copied to belong to another. */
async function fetchImage(url: string, filename: string): Promise<UploadedImage | null> {
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    const blob = await response.blob()
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
    return {
      filename,
      dataUrl,
      base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
      width: 0,
      height: 0,
      bytes: blob.size,
    }
  } catch {
    return null
  }
}

/** Creates a hidden copy: nobody wants the same post on their site twice by accident. */
export async function duplicateRow(
  session: Pick<EditorSession, 'fieldContext' | 'createItem'>,
  collection: CollectionView,
  row: Row,
  locale: string,
): Promise<Duplicate> {
  const { values, skipped } = duplicateValues(collection, row)
  const taken = collection.items.flatMap((item) => [item.slug, ...(item.nextSlug ? [item.nextSlug] : [])])
  const slug = uniqueSlug(String(values[collection.slugFrom]), taken)

  const from = session.fieldContext(itemScope(collection, row.slug), locale)
  const to = session.fieldContext(itemScope(collection, slug), locale)
  const copied = new Map<string, boolean>()

  const copyImages = async (value: FieldValue): Promise<FieldValue> => {
    if (isImageNode(value)) {
      const { src } = value
      if (isRemoteSrc(src) || src.startsWith('/')) return value as FieldValue
      if (!copied.has(src)) {
        const url = from.imageUrl(src)
        const upload = url && (await fetchImage(url, src))
        if (upload) {
          to.onUpload({ ...upload, width: Number(value.width ?? 0), height: Number(value.height ?? 0) })
        }
        copied.set(src, Boolean(upload))
      }
      // Better no picture than a broken one.
      return copied.get(src) ? (value as FieldValue) : null
    }
    if (Array.isArray(value)) return Promise.all(value.map(copyImages))
    if (isRecord(value)) {
      const copies = await Promise.all(
        Object.entries(value).map(async ([key, entry]) => [key, await copyImages(entry as FieldValue)] as const),
      )
      return Object.fromEntries(copies)
    }
    return value
  }

  const next: Record<string, FieldValue> = { _draft: true }
  for (const [field, value] of Object.entries(values)) {
    const copy = await copyImages(value)
    if (copy !== null) next[field] = copy
  }

  return { slug, skipped, undo: session.createItem({ collection: collection.name, locale, slug, values: next }) }
}
