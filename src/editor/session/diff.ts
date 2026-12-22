import type { FieldSchema } from '../../config/index.js'
import { optionsOf, previewValue, valuesEqual, type FieldValue } from '../../core/fields.js'
import { markdownToPlainText } from '../../rich/markdown.js'
import { BREAK, isText, OBJECT, SOFT, type Line } from '../../ui/fields/rich/model.js'
import { parseDoc } from '../../ui/fields/rich/parse.js'

export interface DiffPart {
  readonly kind: 'same' | 'added' | 'removed'
  readonly text: string
}

/** Beyond this, finding the shortest difference costs more than it explains. */
const MAX_CELLS = 400_000
const CONTEXT = 60

/** Word by word, because a client thinks in words and not in characters. */
export function diffText(before: string, after: string): DiffPart[] {
  const a = before.split(/(\s+)/).filter(Boolean)
  const b = after.split(/(\s+)/).filter(Boolean)

  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1
  let end = 0
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end += 1

  const left = a.slice(start, a.length - end)
  const right = b.slice(start, b.length - end)
  const parts: DiffPart[] = []
  const push = (kind: DiffPart['kind'], text: string): void => {
    if (text === '') return
    const last = parts.at(-1)
    if (last?.kind === kind) parts[parts.length - 1] = { kind, text: last.text + text }
    else parts.push({ kind, text })
  }

  push('same', a.slice(0, start).join(''))

  if (left.length * right.length > MAX_CELLS) {
    push('removed', left.join(''))
    push('added', right.join(''))
  } else {
    const width = right.length + 1
    const lengths = new Uint32Array((left.length + 1) * width)
    for (let i = left.length - 1; i >= 0; i -= 1) {
      for (let j = right.length - 1; j >= 0; j -= 1) {
        lengths[i * width + j] =
          left[i] === right[j]
            ? lengths[(i + 1) * width + j + 1]! + 1
            : Math.max(lengths[(i + 1) * width + j]!, lengths[i * width + j + 1]!)
      }
    }

    let i = 0
    let j = 0
    while (i < left.length || j < right.length) {
      if (i < left.length && j < right.length && left[i] === right[j]) {
        push('same', left[i]!)
        i += 1
        j += 1
      } else if (j >= right.length || (i < left.length && lengths[(i + 1) * width + j]! >= lengths[i * width + j + 1]!)) {
        push('removed', left[i]!)
        i += 1
      } else {
        push('added', right[j]!)
        j += 1
      }
    }
  }

  push('same', b.slice(b.length - end).join(''))
  return parts
}

/** Leaves out most of what stayed the same in a long text. */
export function shorten(parts: readonly DiffPart[]): DiffPart[] {
  return parts.map((part, index) => {
    if (part.kind !== 'same' || part.text.length <= CONTEXT * 2) return part
    const head = index === 0 ? '' : part.text.slice(0, CONTEXT)
    const tail = index === parts.length - 1 ? '' : part.text.slice(-CONTEXT)
    return { kind: 'same', text: `${head} … ${tail}` }
  })
}

/** Formatted text the way the editor shows it: words, bullets and cells, but no Markdown. */
export function plainText(markdown: string): string {
  const doc = parseDoc(markdown.replace(/\r\n?/g, '\n'))
  if (!doc) return markdownToPlainText(markdown)

  let text = ''
  let last: Line | null = null
  let number = 0
  for (const line of doc.lines) {
    if (line.list && !line.list.more) number = last?.list?.ordered && !line.startsList ? number + 1 : (line.number ?? 1)
    const words = isText(line)
      ? line.text.map(({ char, shows }) => (char === BREAK ? '\n' : char === SOFT ? ' ' : char === OBJECT ? (shows ?? '') : char)).join('')
      : line.kind === 'rule'
        ? '―'
        : markdownToPlainText(line.markdown)
    const bullet = line.list && !line.list.more ? (line.list.ordered ? `${number}. ` : '• ') : ''
    const close = (line.list && last?.list) || (line.cell && last?.cell?.table.id === line.cell.table.id)
    const sameRow = close && line.cell && last?.cell?.row === line.cell.row
    if (last) text += sameRow ? ' · ' : close ? '\n' : '\n\n'
    text += `${'  '.repeat((line.list?.level ?? 1) - 1)}${bullet}${words}`
    last = line
  }
  return text.trim()
}

/**
 * Where the links of two versions lead that the other one's do not. The words
 * say nothing of it, and nothing is to go online that nobody was shown.
 */
export function linkChanges(before: string, after: string): { removed: string[]; added: string[] } {
  const [old, next] = [linksIn(before), linksIn(after)]
  return {
    removed: [...old].filter((href) => !next.has(href)),
    added: [...next].filter((href) => !old.has(href)),
  }
}

function linksIn(markdown: string): Set<string> {
  const cells = parseDoc(markdown.replace(/\r\n?/g, '\n'))?.lines.flatMap((line) => line.text) ?? []
  return new Set(cells.flatMap(({ marks }) => marks.flatMap((mark) => (mark.type === 'link' && mark.href ? [mark.href] : []))))
}

/** A value as a client would say it. */
export function displayValue(schema: FieldSchema | null, value: FieldValue | undefined): string {
  if (value === undefined || value === null || value === '') return ''

  if (schema?.type === 'date' && typeof value === 'string') {
    const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value)
    if (!Number.isNaN(date.getTime())) return date.toLocaleDateString(undefined, { dateStyle: 'long' })
  }

  if (schema?.type === 'richtext' && typeof value === 'string') return plainText(value)
  return typeof value === 'string' && schema?.type !== 'select' ? value : previewValue(value, schema)
}

export interface ListDifference {
  readonly kind: 'added' | 'removed' | 'edited'
  readonly before: FieldValue
  readonly after: FieldValue
}

/** What happened to a list's entries, leaving aside where they are. */
export function diffList(before: readonly FieldValue[], after: readonly FieldValue[]): ListDifference[] {
  const gone = new Map(before.entries())
  const fresh = new Map(after.entries())

  for (const [index, entry] of after.entries()) {
    const match = [...gone].find(([, other]) => valuesEqual(other, entry))
    if (!match) continue
    gone.delete(match[0])
    fresh.delete(index)
  }

  const result: ListDifference[] = []
  for (const [index, entry] of [...gone]) {
    // Something else in the same place is the same entry, rewritten.
    if (fresh.has(index) || (gone.size === 1 && fresh.size === 1)) {
      const at = fresh.has(index) ? index : [...fresh.keys()][0]!
      result.push({ kind: 'edited', before: entry, after: fresh.get(at)! })
      fresh.delete(at)
    } else {
      result.push({ kind: 'removed', before: entry, after: null })
    }
  }
  for (const entry of fresh.values()) result.push({ kind: 'added', before: null, after: entry })
  return result
}
