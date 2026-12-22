import { FILLER, OBJECT_ATTRIBUTE } from './render.js'

/**
 * The selection inside a shadow root, which every browser hands out in its own
 * way: Chrome on the root itself, Safari only when given the root, Firefox as
 * if there were no root at all.
 */
export interface DomRange {
  readonly anchor: DomPoint
  readonly focus: DomPoint
}

export interface DomPoint {
  readonly node: Node
  readonly offset: number
}

type RootWithSelection = ShadowRoot & { getSelection?: () => Selection | null }
type ComposedSelection = Selection & {
  getComposedRanges?: (...roots: unknown[]) => StaticRange[]
  direction?: string
}

export function readSelection(within: HTMLElement): DomRange | null {
  const root = within.getRootNode() as RootWithSelection
  const selection = within.ownerDocument.getSelection() as ComposedSelection | null

  const accept = (anchor: Node | null, start: number, focus: Node | null, end: number): DomRange | null =>
    anchor && focus && within.contains(anchor) && within.contains(focus)
      ? { anchor: { node: anchor, offset: start }, focus: { node: focus, offset: end } }
      : null
  const plain = (from: Selection | null | undefined): DomRange | null =>
    from ? accept(from.anchorNode, from.anchorOffset, from.focusNode, from.focusOffset) : null

  if (typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot) {
    const own = plain(root.getSelection?.())
    if (own) return own

    if (selection?.getComposedRanges) {
      // The argument changed between Safari 17 and the standard.
      for (const argument of [{ shadowRoots: [root] }, root]) {
        try {
          const [range] = selection.getComposedRanges(argument)
          const found = range && accept(range.startContainer, range.startOffset, range.endContainer, range.endOffset)
          if (found) return selection.direction === 'backward' ? { anchor: found.focus, focus: found.anchor } : found
        } catch {
          // The other form, then.
        }
      }
    }
  }
  return plain(selection)
}

export function writeSelection(within: HTMLElement, { anchor, focus }: DomRange): void {
  within.ownerDocument.getSelection()?.setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset)
}

const isFiller = (node: Node): boolean => node instanceof HTMLElement && node.hasAttribute(FILLER)
const isObject = (node: Node): boolean => node instanceof HTMLElement && node.hasAttribute(OBJECT_ATTRIBUTE)

/** Number of characters a node stands for. */
function lengthOf(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) return (node as Text).length
  if (isFiller(node)) return 0
  if (isObject(node) || node.nodeName === 'BR') return 1
  let sum = 0
  for (const child of node.childNodes) sum += lengthOf(child)
  return sum
}

/** The text of a line as it is in the document right now. */
export function readText(node: Node, signs: { break: string; object: string }): string {
  if (node.nodeType === Node.TEXT_NODE) return (node as Text).data
  if (isFiller(node)) return ''
  if (isObject(node)) return signs.object
  if (node.nodeName === 'BR') return signs.break
  let text = ''
  for (const child of node.childNodes) text += readText(child, signs)
  return text
}

/** How many characters come before a point in its line. */
export function offsetIn(line: HTMLElement, { node, offset }: DomPoint): number {
  let sum = 0
  if (node.nodeType === Node.TEXT_NODE) sum = offset
  else for (let index = 0; index < offset && index < node.childNodes.length; index += 1) sum += lengthOf(node.childNodes[index]!)

  for (let current: Node = node; current !== line; current = current.parentNode!) {
    if (isObject(current)) sum = 0
    for (let before = current.previousSibling; before; before = before.previousSibling) sum += lengthOf(before)
  }
  return sum
}

/** The other way round. Between two elements it stays with the text before. */
export function pointIn(line: HTMLElement, at: number): DomPoint {
  let left = at
  const find = (node: Node): DomPoint | null => {
    for (let index = 0; index < node.childNodes.length; index += 1) {
      const child = node.childNodes[index]!
      const length = lengthOf(child)
      if (child.nodeType === Node.TEXT_NODE) {
        if (left <= length) return { node: child, offset: left }
      } else if (left === 0 && (isFiller(child) || isObject(child) || child.nodeName === 'BR')) {
        return { node, offset: index }
      } else if (!isObject(child) && child.nodeName !== 'BR' && left <= length) {
        const inside = find(child)
        if (inside) return inside
      }
      left -= length
    }
    return null
  }
  return find(line) ?? { node: line, offset: line.childNodes.length }
}
