/**
 * Formatting as edits to the text a client is looking at. Each command touches
 * only the selected words or lines, so everything the developer wrote around
 * them — odd spacing, a `*` where we would write `-` — stays byte for byte.
 */
export interface TextState {
  readonly value: string
  readonly start: number
  readonly end: number
}

export type RichCommand = 'bold' | 'italic' | 'heading' | 'subheading' | 'bullets' | 'numbers' | 'quote'

const MARKS = { bold: '**', italic: '*' } as const

/** Matches the prefix a line already has, whichever way it was written. */
const PREFIX = {
  heading: /^##\s+/,
  subheading: /^###\s+/,
  bullets: /^\s*[-*+]\s+/,
  numbers: /^\s*\d+[.)]\s+/,
  quote: /^>\s?/,
} as const

const ANY_BLOCK = /^(?:#{1,6}\s+|\s*[-*+]\s+|\s*\d+[.)]\s+|>\s?)/

function linesAround({ value, start, end }: TextState): { from: number; to: number; lines: string[] } {
  const from = value.lastIndexOf('\n', start - 1) + 1
  // A selection ending right after a line break does not include the next line.
  const last = end > start && value[end - 1] === '\n' ? end - 1 : end
  const next = value.indexOf('\n', last)
  const to = next === -1 ? value.length : next
  return { from, to, lines: value.slice(from, to).split('\n') }
}

/** Counts the `*` directly before and after, to tell `*` from `**` from `***`. */
function starsAround(value: string, start: number, end: number): number {
  let count = 0
  while (value[start - 1 - count] === '*' && value[end + count] === '*') count += 1
  return count
}

function hasMark(stars: number, command: 'bold' | 'italic'): boolean {
  return command === 'bold' ? stars === 2 || stars === 3 : stars === 1 || stars === 3
}

/** A double click also selects the space after a word, which is not meant. */
function trimSelection({ value, start, end }: TextState): { start: number; end: number } {
  while (start < end && /\s/.test(value[start]!)) start += 1
  while (end > start && /\s/.test(value[end - 1]!)) end -= 1
  return { start, end }
}

function wordAt(value: string, at: number): { start: number; end: number } {
  let start = at
  let end = at
  while (start > 0 && /[\p{L}\p{N}_'’-]/u.test(value[start - 1]!)) start -= 1
  while (end < value.length && /[\p{L}\p{N}_'’-]/u.test(value[end]!)) end += 1
  return { start, end }
}

function toggleMark(state: TextState, command: 'bold' | 'italic'): TextState {
  const mark = MARKS[command]
  const { value } = state

  // Stars next to spaces are just stars, so the mark hugs the words.
  let { start, end } = state.start === state.end ? wordAt(value, state.start) : trimSelection(state)

  // Selecting `**word**` with its stars means the same as selecting `word`.
  const selected = value.slice(start, end)
  const outer = /^(\*{1,3})([^*]+)\1$/.exec(selected)
  if (outer) {
    start += outer[1]!.length
    end -= outer[1]!.length
  }

  if (hasMark(starsAround(value, start, end), command)) {
    return {
      value: value.slice(0, start - mark.length) + value.slice(start, end) + value.slice(end + mark.length),
      start: start - mark.length,
      end: end - mark.length,
    }
  }

  // One pair of stars cannot span paragraphs or list entries.
  const text = value
    .slice(start, end)
    .split('\n')
    .map((line) => {
      if (start === end) return `${mark}${mark}`
      const prefix = ANY_BLOCK.exec(line)?.[0] ?? ''
      const body = line.slice(prefix.length)
      return body.trim() === '' ? line : `${prefix}${mark}${body}${mark}`
    })
    .join('\n')

  const multiline = value.slice(start, end).includes('\n')

  return {
    value: value.slice(0, start) + text + value.slice(end),
    start: multiline ? start : start + mark.length,
    end: multiline ? start + text.length : start + text.length - mark.length,
  }
}

function toggleBlock(state: TextState, command: keyof typeof PREFIX): TextState {
  const { from, to, lines } = linesAround(state)
  const filled = lines.filter((line) => line.trim() !== '')
  const active = filled.length > 0 && filled.every((line) => PREFIX[command].test(line))

  let count = 0
  const next = lines.map((line) => {
    if (line.trim() === '' && lines.length > 1) return line
    if (active) return line.replace(PREFIX[command], '')

    count += 1
    const prefix = {
      heading: '## ',
      subheading: '### ',
      bullets: '- ',
      numbers: `${count}. `,
      quote: '> ',
    }[command]
    return prefix + line.replace(ANY_BLOCK, '')
  })

  // A list or quote directly under a paragraph would read as part of it.
  const before = state.value.slice(0, from)
  const above = before.slice(0, -1).split('\n').at(-1) ?? ''
  const gap =
    !active && from > 0 && above.trim() !== '' && !PREFIX[command].test(above) ? '\n' : ''

  const text = next.join('\n')
  const value = before + gap + text + state.value.slice(to)

  if (state.start === state.end) {
    const shift = gap.length + next[0]!.length - lines[0]!.length
    const caret = Math.max(from + gap.length, state.start + shift)
    return { value, start: caret, end: caret }
  }

  return { value, start: from + gap.length, end: from + gap.length + text.length }
}

export function applyCommand(state: TextState, command: RichCommand): TextState {
  return command === 'bold' || command === 'italic' ? toggleMark(state, command) : toggleBlock(state, command)
}

/** Which buttons should look pressed for the current selection. */
export function activeCommands(state: TextState): ReadonlySet<RichCommand> {
  const active = new Set<RichCommand>()
  const { start, end } = state.start === state.end ? wordAt(state.value, state.start) : trimSelection(state)

  if (end > start) {
    const stars = starsAround(state.value, start, end)
    if (hasMark(stars, 'bold')) active.add('bold')
    if (hasMark(stars, 'italic')) active.add('italic')
  }

  const lines = linesAround(state).lines.filter((line) => line.trim() !== '')
  for (const command of Object.keys(PREFIX) as Array<keyof typeof PREFIX>) {
    if (lines.length > 0 && lines.every((line) => PREFIX[command].test(line))) active.add(command)
  }

  return active
}

/** Enter inside a list or quote starts the next entry; on an empty one it ends the list. */
export function continueBlock(state: TextState): TextState | null {
  const { value, start, end } = state
  if (start !== end) return null

  const from = value.lastIndexOf('\n', start - 1) + 1
  const line = value.slice(from, start)
  const match = /^(\s*)(?:([-*+])|(\d+)([.)])|(>))(\s+)/.exec(line)
  if (!match) return null

  const rest = value.slice(start).split('\n', 1)[0]!
  if (line.length === match[0].length && rest.trim() === '') {
    return { value: value.slice(0, from) + value.slice(start), start: from, end: from }
  }

  const [, indent, bullet, number, dot, quote, space] = match
  const marker = bullet ?? quote ?? `${Number(number) + 1}${dot}`
  const text = `\n${indent}${marker}${space}`
  return { value: value.slice(0, start) + text + value.slice(end), start: start + text.length, end: start + text.length }
}

export interface LinkTarget {
  /** Range the link, or the text about to become one, occupies. */
  readonly start: number
  readonly end: number
  readonly text: string
  readonly href: string
  readonly existing: boolean
}

const LINK = /(?<!!)\[((?:\\.|[^\]\\\n])*)\]\(\s*<?([^\s)>]*)>?(?:\s+"[^"\n]*")?\s*\)/g

export function linkAt(state: TextState): LinkTarget {
  for (const match of state.value.matchAll(LINK)) {
    const end = match.index + match[0].length
    if (match.index <= state.start && state.end <= end) {
      return { start: match.index, end, text: match[1]!, href: match[2]!, existing: true }
    }
  }

  const { start, end } = state.start === state.end ? wordAt(state.value, state.start) : trimSelection(state)
  return { start, end, text: state.value.slice(start, end), href: '', existing: false }
}

export function setLink(state: TextState, target: LinkTarget, text: string, href: string): TextState {
  const label = text.trim().replace(/\s*\n\s*/g, ' ') || href
  // A bracket or space inside the address would end it early.
  const address = href.replace(/[\s()<>]/g, (character) => `%${character.charCodeAt(0).toString(16).padStart(2, '0')}`)
  const link = `[${label.replace(/(?<!\\)[[\]]/g, '\\$&')}](${address})`
  const end = target.start + link.length
  return { value: state.value.slice(0, target.start) + link + state.value.slice(target.end), start: end, end }
}

export function removeLink(state: TextState, target: LinkTarget): TextState {
  return {
    value: state.value.slice(0, target.start) + target.text + state.value.slice(target.end),
    start: target.start,
    end: target.start + target.text.length,
  }
}

/**
 * Completes what people actually type. `example.com` without a scheme is a link
 * to a page called "example.com" on the client's own site.
 */
export function normaliseAddress(input: string): string | null {
  const address = input.trim()
  if (address === '') return null
  if (/^(?:https?:\/\/|mailto:|tel:)\S+$/i.test(address)) return address
  if (/^[/#?]/.test(address)) return address
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(address)) return `mailto:${address}`
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(address)) return null
  return /^[^\s/]+\.[^\s/.]{2,}(?::\d+)?(?:[/?#]\S*)?$/.test(address) ? `https://${address}` : null
}
