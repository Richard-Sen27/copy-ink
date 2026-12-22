import {
  activeBlocks,
  activeMarks,
  autoformat,
  breakLine,
  caret,
  changeTable,
  deleteRange,
  deleteSelection,
  edgesOf,
  indent,
  insertLines,
  insertTable,
  insertText,
  isCollapsed,
  joinBackward,
  joinForward,
  linkAddress,
  linkSpot,
  marksAt,
  nextCell,
  openState,
  removeLine,
  removeLink,
  replaceText,
  setBlock,
  setLink,
  sliceOf,
  splitLine,
  toggleMark,
  type BlockCommand,
  type LinkSpot,
  type Point,
  type Range,
  type State,
  type TableCommand,
} from './edit.js'
import { BREAK, isText, OBJECT, textOf, type Line } from './model.js'
import { parseDoc } from './parse.js'
import { readHtml, readPlain } from './paste.js'
import { arrange, elementFor, renderText, tagFor, toHtml, type BlockActions } from './render.js'
import { offsetIn, pointIn, readSelection, readText, writeSelection, type DomPoint } from './selection.js'
import { serialise } from './serialise.js'

export type RichCommand =
  | 'bold'
  | 'italic'
  | 'code'
  | BlockCommand
  | 'table'
  | 'undo'
  | 'redo'
  | 'indent'
  | 'outdent'
  | TableCommand

/** What the toolbar shows. */
export interface Status {
  readonly active: ReadonlySet<string>
  readonly inList: boolean
  readonly inTable: boolean
  /** Address of the link the cursor is in. */
  readonly href: string | null
  readonly canUndo: boolean
  readonly canRedo: boolean
}

export interface ViewOptions {
  readonly source: string
  readonly onChange: (source: string) => void
  readonly onStatus: (status: Status) => void
  /** The browser does not tell where the cursor is. */
  readonly onUnsupported: () => void
  readonly onSource: () => void
}

/** Without these there is no way to know what a key press is about to do. */
export function canEdit(source: string): boolean {
  return (
    typeof InputEvent !== 'undefined' &&
    'getTargetRanges' in InputEvent.prototype &&
    typeof Selection !== 'undefined' &&
    'setBaseAndExtent' in Selection.prototype &&
    parseDoc(source) !== null
  )
}

const SIGNS = { break: BREAK, object: OBJECT }
/** Typing without a longer pause than this is undone in one go. */
const PAUSE_MS = 900
const MAX_HISTORY = 300

/** Put on the clipboard along with the text, to recognise our own content by. */
const SLICE = 'data-ci-slice'
let clipboard: { readonly id: string; readonly lines: readonly Line[] } | null = null

/**
 * The editable element. Its contents belong to this class, not to React:
 * whatever happens becomes a change to the lines first, and the elements
 * follow. The exceptions are plain typing and input methods, which the browser
 * does itself, so that autocorrect, dead keys and Japanese keep working. What
 * came out is then read back.
 */
export class RichView {
  private state: State
  private written: string
  private readonly elements = new Map<number, HTMLElement>()
  private readonly ids = new WeakMap<Node, number>()
  private readonly shown = new WeakMap<HTMLElement, Line['text']>()
  private layout = ''
  private history: State[]
  private at = 0
  private lastEdit: { readonly kind: string; readonly line: number; readonly time: number } | null = null
  private composing = false
  /** The browser was left to do this one. */
  private native = false
  private unreadable = 0
  private readonly stop = new AbortController()

  constructor(
    readonly element: HTMLElement,
    private readonly options: ViewOptions,
  ) {
    this.written = options.source
    this.state = openState(parseDoc(options.source)!)
    this.history = [this.state]
    this.render()

    const on = <K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void): void =>
      element.addEventListener(type, handler, { signal: this.stop.signal })
    on('beforeinput', this.onBeforeInput)
    on('input', this.onInput)
    on('compositionstart', this.onCompositionStart)
    on('compositionend', this.onCompositionEnd)
    on('keydown', this.onKeyDown)
    on('copy', this.onCopy)
    on('cut', this.onCopy)
    on('paste', this.onPaste)
    on('mousedown', this.onMouseDown)
    on('focus', this.onFocus)
    // Following a link would leave the form behind.
    on('click', (event) => (event.target as Element).closest('a') && event.preventDefault())
    // Dragging text around would bypass everything above.
    on('dragstart', (event) => event.preventDefault())
    on('drop', (event) => event.preventDefault())
    document.addEventListener('selectionchange', this.onSelectionChange, { signal: this.stop.signal })
    this.report()
  }

  destroy(): void {
    this.stop.abort()
  }

  /** For a value that did not come from here, such as an undo in the page's toolbar. */
  setSource(source: string): boolean {
    if (source === this.written) return true
    const doc = parseDoc(source)
    if (!doc) return false
    this.written = source
    const { range } = this.state
    const last = doc.lines.length - 1
    const keep = (point: Point): Point => {
      const line = Math.max(0, Math.min(point.line, last))
      return { line, at: Math.min(point.at, doc.lines[line]?.text.length ?? 0) }
    }
    this.state = { ...openState(doc), range: { anchor: keep(range.anchor), head: keep(range.head) } }
    this.remember('source')
    this.render()
    if (this.focused) this.select()
    this.report()
    return true
  }

  /** With a number, the cursor goes behind that many letters. */
  focus(letters?: number): void {
    if (letters !== undefined) this.state = { ...this.state, range: this.behind(letters) }
    this.element.focus({ preventScroll: true })
    this.select()
    this.reveal(letters !== undefined)
    this.report()
  }

  private behind(letters: number): Range {
    let left = letters
    const count = (text: string): number => text.replace(/\s/g, '').length
    for (const [index, line] of this.state.doc.lines.entries()) {
      if (!isText(line)) {
        left -= count(this.elements.get(line.id)!.firstElementChild?.textContent ?? '')
        if (left < 0) return caret(index, 0)
        continue
      }
      for (const [at, cell] of line.text.entries()) {
        // A click right behind the last letter of a line belongs to that line.
        if (left <= 0) return caret(index, at)
        left -= count(cell.shows ?? (cell.char === OBJECT ? '' : cell.char))
      }
      if (left <= 0 && line.text.length > 0) return caret(index, line.text.length)
    }
    return caret(0, 0)
  }

  run(command: RichCommand): void {
    this.readRange()
    switch (command) {
      case 'undo':
        return this.travel(-1)
      case 'redo':
        return this.travel(1)
      case 'bold':
      case 'italic':
      case 'code':
        return this.apply(toggleMark(this.state, command), 'format')
      case 'table':
        return this.apply(insertTable(this.state), 'table')
      case 'indent':
        return this.apply(indent(this.state, 1), 'format')
      case 'outdent':
        return this.apply(indent(this.state, -1), 'format')
      case 'heading':
      case 'subheading':
      case 'bullets':
      case 'numbers':
      case 'quote':
        return this.apply(setBlock(this.state, command), 'format')
      default:
        return this.apply(changeTable(this.state, command), 'table')
    }
  }

  /** Null on something a link cannot be put on. */
  link(): LinkSpot | null {
    this.readRange()
    return isText(this.state.doc.lines[edgesOf(this.state.range).from.line]) ? linkSpot(this.state) : null
  }

  setLink(spot: LinkSpot, text: string, href: string): void {
    this.apply(setLink(this.state, spot, text, href), 'format')
    this.focus()
  }

  removeLink(spot: LinkSpot): void {
    this.apply(removeLink(this.state, spot), 'format')
    this.focus()
  }

  // --- applying -------------------------------------------------------------------------

  private apply(next: State, kind: string): void {
    if (next === this.state) return
    const changed = next.doc !== this.state.doc
    if (changed) {
      const result = serialise(next.doc)
      this.state = result.faithful
        ? { ...next, doc: result.doc }
        : { ...openState(result.doc), range: this.fitted(next.range, result.doc.lines) }
      this.remember(kind)
      this.emit(result.markdown)
      this.render()
    } else this.state = next

    if (!this.composing) {
      this.select()
      this.reveal()
    }
    this.report()
  }

  private fitted(range: Range, lines: readonly Line[]): Range {
    const fit = ({ line, at }: Point): Point => {
      const index = Math.max(0, Math.min(line, lines.length - 1))
      return { line: index, at: Math.min(at, lines[index]?.text.length ?? 0) }
    }
    return { anchor: fit(range.anchor), head: fit(range.head) }
  }

  private emit(source: string): void {
    if (source === this.written) return
    this.written = source
    this.options.onChange(source)
  }

  private remember(kind: string): void {
    const now = { kind, line: this.state.range.head.line, time: Date.now() }
    const last = this.lastEdit
    const joins =
      last !== null && kind === last.kind && now.line === last.line && now.time - last.time < PAUSE_MS && (kind === 'type' || kind === 'delete')
    this.lastEdit = now

    const past = this.history.slice(0, joins && this.at > 0 ? this.at : this.at + 1)
    this.history = [...past, this.state].slice(-MAX_HISTORY)
    this.at = this.history.length - 1
  }

  private travel(by: 1 | -1): void {
    const target = this.history[this.at + by]
    if (!target) return
    // Back to where the cursor was before the change, not after the one before it.
    this.at += by
    this.lastEdit = null
    this.state = { ...target, typing: null }
    this.emit(serialise(target.doc).markdown)
    this.render()
    this.select()
    this.reveal()
    this.report()
  }

  private report(): void {
    const line = this.state.doc.lines[this.state.range.head.line]
    this.options.onStatus({
      active: new Set<string>([...activeMarks(this.state), ...activeBlocks(this.state)]),
      inList: line?.list != null,
      inTable: line?.cell != null,
      href: line && isText(line) && isCollapsed(this.state.range) ? linkSpot(this.state).href || null : null,
      canUndo: this.at > 0,
      canRedo: this.at < this.history.length - 1,
    })
  }

  // --- elements ----------------------------------------------------------------------------

  private readonly actions: BlockActions = {
    onRemove: (id) => {
      const index = this.state.doc.lines.findIndex((line) => line.id === id)
      if (index === -1) return
      this.apply(removeLine(this.state, index), 'block')
      this.focus()
    },
    onSource: () => this.options.onSource(),
  }

  private render(): void {
    const { lines, definitions } = this.state.doc
    const layout = JSON.stringify(
      lines.map((line) => [line.id, tagFor(line), line.quote, line.startsQuote, line.list, line.startsList, line.number, line.cell?.table.id, line.cell?.row, line.cell?.table.align]),
    )

    if (layout !== this.layout) {
      const known = new Map(this.elements)
      this.elements.clear()
      for (const line of lines) {
        const before = known.get(line.id)
        const fits = before && (!isText(line) || before.localName === tagFor(line))
        const element = fits ? before : elementFor(line, definitions, this.actions)
        this.elements.set(line.id, element)
        this.ids.set(element, line.id)
      }
      this.element.replaceChildren(...arrange(lines, this.elements))
      this.layout = layout
    }

    for (const line of lines) {
      const element = this.elements.get(line.id)!
      if (!isText(line) || this.shown.get(element) === line.text) continue
      this.shown.set(element, line.text)
      // Leaving alone what is right already keeps the browser's spelling marks.
      const next = document.createElement(element.localName)
      next.appendChild(renderText(line.text))
      if (!sameContent(element, next)) element.replaceChildren(...next.childNodes)
    }

    const [only] = lines
    const empty = lines.length === 1 && only!.kind === 'paragraph' && !only!.list && !only!.quote && only!.text.length === 0
    this.element.toggleAttribute('data-empty', empty)
  }

  // --- selection --------------------------------------------------------------------------------

  private get focused(): boolean {
    return (this.element.getRootNode() as Document | ShadowRoot).activeElement === this.element
  }

  private toPoint(point: DomPoint): Point | null {
    const { lines } = this.state.doc
    const indexOf = (node: Node): number => {
      const id = this.ids.get(node)
      return id === undefined ? -1 : lines.findIndex((line) => line.id === id)
    }

    for (let node: Node | null = point.node; node && node !== this.element; node = node.parentNode) {
      const index = indexOf(node)
      if (index === -1) continue
      return { line: index, at: isText(lines[index]) ? offsetIn(node as HTMLElement, point) : 0 }
    }

    // Between two lines: at the start of the next, or else the end of the last.
    const next = point.node.childNodes[point.offset]
    const following = lines.findIndex((line) => {
      const element = this.elements.get(line.id)
      return next && element && (next === element || next.contains(element) || Boolean(next.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING))
    })
    if (following !== -1) return { line: following, at: 0 }
    return this.element.contains(point.node) ? { line: lines.length - 1, at: lines.at(-1)!.text.length } : null
  }

  private toDom({ line, at }: Point): DomPoint {
    const target = this.state.doc.lines[line]!
    const element = this.elements.get(target.id)!
    if (isText(target)) return pointIn(element, at)
    const parent = element.parentNode!
    return { node: parent, offset: [...parent.childNodes].indexOf(element) }
  }

  /** Takes over where the cursor is now. False if that cannot be told. */
  private readRange(): boolean {
    if (!this.focused) return true
    const found = readSelection(this.element)
    const anchor = found && this.toPoint(found.anchor)
    const head = found && this.toPoint(found.focus)
    if (!anchor || !head) return false

    const { range } = this.state
    const same = (a: Point, b: Point): boolean => a.line === b.line && a.at === b.at
    if (!same(anchor, range.anchor) || !same(head, range.head)) this.state = { ...this.state, range: { anchor, head }, typing: null }
    return true
  }

  private select(): void {
    if (!this.focused) return
    const { anchor, head } = this.state.range
    writeSelection(this.element, { anchor: this.toDom(anchor), focus: this.toDom(head) })
    this.markBlock()
  }

  /** A protected block has no cursor to show that it is the one meant. */
  private markBlock(): void {
    const { anchor, head } = this.state.range
    this.state.doc.lines.forEach((line, index) => {
      if (isText(line)) return
      const chosen = this.focused && anchor.line === head.line && index === head.line
      this.elements.get(line.id)?.toggleAttribute('data-selected', chosen)
    })
  }

  /** Browsers scroll along while typing, but not when the cursor is put somewhere. */
  private reveal(opening = false): void {
    if (!this.focused) return
    const line = this.state.doc.lines[this.state.range.head.line]!
    const element = this.elements.get(line.id)!
    const { node, offset } = this.toDom(this.state.range.head)
    const range = document.createRange()
    range.setStart(node, offset)
    // An empty line has no text to measure.
    const caret = [...(range.getClientRects?.() ?? [])].at(-1) ?? element.getBoundingClientRect()
    let { top, bottom } = caret

    for (let parent: Element | null = this.element; parent; parent = parentOf(parent)) {
      const style = getComputedStyle(parent)
      const isRoot = parent === document.scrollingElement
      if (!isRoot && !/auto|scroll/.test(style.overflowY)) continue
      const box = parent.getBoundingClientRect()
      const [from, to] = isRoot ? [0, window.visualViewport?.height ?? window.innerHeight] : [box.top, box.bottom]
      // The toolbar stays at the top while the page scrolls beneath it.
      const bar = parent === this.element ? 0 : (this.element.parentElement?.firstElementChild?.clientHeight ?? 0)
      const upper = from + (parseFloat(style.scrollPaddingTop) || 0) + bar + 8
      const lower = to - (parseFloat(style.scrollPaddingBottom) || 0) - 8
      const outside = top < upper || bottom > lower
      // Opening a text somewhere in the middle shows what comes before as well.
      const by = !outside ? 0 : opening ? top - upper - (lower - upper) / 3 : top < upper ? top - upper : bottom - lower
      if (by === 0) continue
      const before = parent.scrollTop
      parent.scrollTop += by
      const moved = parent.scrollTop - before
      top -= moved
      bottom -= moved
    }
  }

  private readonly onSelectionChange = (): void => {
    if (this.composing || this.native || !this.focused || !this.readRange()) return
    this.markBlock()
    this.report()
  }

  private readonly onFocus = (): void => {
    requestAnimationFrame(() => {
      if (!this.focused || this.stop.signal.aborted) return
      if (this.readRange()) {
        this.unreadable = 0
        return
      }
      this.select()
      if (this.readRange()) return
      this.unreadable += 1
      if (this.unreadable > 1) this.options.onUnsupported()
      else this.onFocus()
    })
  }

  private readonly onMouseDown = (event: MouseEvent): void => {
    const target = event.target as Element
    const index = this.state.doc.lines.findIndex((line) => !isText(line) && this.elements.get(line.id)?.contains(target))
    if (index === -1) return
    event.preventDefault()
    if (target.closest('button')) return
    this.state = { ...this.state, range: caret(index, 0), typing: null }
    this.element.focus({ preventScroll: true })
    this.select()
    this.report()
  }

  // --- keys and input ------------------------------------------------------------------------------

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.isComposing || this.composing) return
    const command = event.metaKey || event.ctrlKey
    const key = event.key.toLowerCase()
    const line = (): Line => this.state.doc.lines[this.state.range.head.line]!

    if (command && !event.altKey && (key === 'z' || (key === 'y' && !event.shiftKey))) {
      event.preventDefault()
      this.travel(key === 'y' || event.shiftKey ? 1 : -1)
      return
    }
    if (command || event.altKey) return

    if (event.key === 'Tab') {
      this.readRange()
      const by = event.shiftKey ? -1 : 1
      // Anywhere else, and at the edges, Tab leaves the field as it does in every form.
      const next = line().cell ? nextCell(this.state, by) : line().list ? indent(this.state, by) : this.state
      if (next === this.state) return
      event.preventDefault()
      this.apply(next, 'format')
      return
    }

    if (event.key === 'Enter' && event.shiftKey) {
      event.preventDefault()
      this.readRange()
      this.apply(breakLine(this.state), 'enter')
      return
    }

    // Browsers disagree on what these mean with a protected block selected.
    if (isText(line()) || !isCollapsed(this.state.range)) return
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      this.apply(removeLine(this.state, this.state.range.head.line), 'block')
    } else if (event.key === 'Enter') {
      event.preventDefault()
      this.apply(splitLine(this.state), 'enter')
    }
  }

  private readonly onBeforeInput = (event: InputEvent): void => {
    const { inputType: type } = event
    if (this.composing || /Composition/.test(type)) return
    if (!event.cancelable) {
      // Some phone keyboards do not ask. What they did is looked at afterwards.
      this.native = true
      return
    }
    this.readRange()

    if (type === 'insertText' && this.canLeaveToBrowser(event.data ?? '')) {
      this.native = true
      return
    }
    event.preventDefault()
    this.handle(type, event)
  }

  private handle(type: string, event: InputEvent): void {
    const { state } = this
    const text = (): string => event.data ?? event.dataTransfer?.getData('text/plain') ?? ''

    switch (type) {
      case 'insertText':
      case 'insertFromYank':
        return this.type(text())
      case 'insertReplacementText': {
        const target = this.targetOf(event)
        return this.apply(insertText(target ? { ...state, range: target } : state, text()), 'replace')
      }
      case 'insertParagraph':
        return this.apply(splitLine(this.withLink()), 'enter')
      case 'insertLineBreak':
        return this.apply(breakLine(state), 'enter')
      case 'formatBold':
        return this.run('bold')
      case 'formatItalic':
        return this.run('italic')
      case 'historyUndo':
        return this.travel(-1)
      case 'historyRedo':
        return this.travel(1)
    }
    // Pasting and cutting have their own events.
    if (type.startsWith('delete') && type !== 'deleteByCut') this.erase(type, event)
  }

  private type(text: string): void {
    const kind = 'type'
    if (text !== ' ') return this.apply(insertText(this.state, text), kind)

    const { typing } = this.state
    const spaced = insertText(typing ? this.state : this.withLink(), ' ')
    this.apply(typing ? { ...spaced, typing } : spaced, kind)
    const formatted = autoformat(this.state)
    if (formatted !== this.state) this.apply(formatted, 'autoformat')
  }

  /** The address before the cursor is complete once something else follows it. */
  private withLink(): State {
    return linkAddress(this.state)
  }

  private erase(type: string, event: InputEvent): void {
    const { state } = this
    if (!isCollapsed(state.range)) return this.apply(deleteSelection(state), 'delete-selection')
    const { head } = state.range
    const line = state.doc.lines[head.line]!
    const backwards = !/Forward/.test(type)
    if (!isText(line)) return this.apply(removeLine(state, head.line), 'block')

    if (backwards ? head.at === 0 : head.at === line.text.length) {
      return this.apply(backwards ? joinBackward(state) : joinForward(state), 'join')
    }

    const target = this.targetOf(event)
    const edges = target && edgesOf(target)
    const within = edges && edges.from.line === head.line && edges.to.line === head.line && edges.from.at < edges.to.at
    if (within) {
      // Never less than one visible character: Firefox takes combined emoji apart.
      const from = backwards ? Math.min(head.at - stepBack(line, head.at), edges.from.at) : edges.from.at
      const to = backwards ? edges.to.at : Math.max(head.at + stepOn(line, head.at), edges.to.at)
      return this.apply(deleteRange(state, { line: head.line, at: from }, { line: head.line, at: to }), 'delete')
    }

    // Word and line deletions reach for the neighbouring line at times. This one is enough.
    const wide = !/Content/.test(type)
    const at = backwards ? (wide ? 0 : head.at - stepBack(line, head.at)) : wide ? line.text.length : head.at + stepOn(line, head.at)
    const other = { line: head.line, at }
    this.apply(backwards ? deleteRange(state, other, head) : deleteRange(state, head, other), 'delete')
  }

  private targetOf(event: InputEvent): Range | null {
    const [range] = event.getTargetRanges()
    if (!range || !this.element.contains(range.startContainer) || !this.element.contains(range.endContainer)) return null
    const anchor = this.toPoint({ node: range.startContainer, offset: range.startOffset })
    const head = this.toPoint({ node: range.endContainer, offset: range.endOffset })
    return anchor && head ? { anchor, head } : null
  }

  /** Letters within plain text. The browser does those, for the sake of its autocorrect. */
  private canLeaveToBrowser(data: string): boolean {
    const { range, typing, doc } = this.state
    const { line: index, at } = range.head
    const line = doc.lines[index]!
    if (typing || data === ' ' || data === '' || !isCollapsed(range) || !isText(line) || at === 0) return false
    // At the edge of bold text or a link, whose side it lands on is up to the browser.
    const same = (a: readonly unknown[] | undefined, b: readonly unknown[]): boolean => a !== undefined && a.length === b.length && a.every((mark, i) => mark === b[i])
    const now = marksAt(line, at)
    const left = line.text[at - 1]
    return left!.char !== BREAK && left!.char !== OBJECT && same(left!.marks, now) && (at === line.text.length || same(line.text[at]!.marks, now))
  }

  private readonly onInput = (event: Event): void => {
    const { inputType } = event as InputEvent
    if (this.composing) {
      this.absorb()
      return
    }
    if (!this.native) return
    this.native = false

    if (inputType === 'insertParagraph' || inputType === 'insertLineBreak') {
      // The browser has split elements that are ours. They are put back, and split properly.
      this.rebuild()
      this.apply(inputType === 'insertParagraph' ? splitLine(this.state) : breakLine(this.state), 'enter')
      return
    }
    this.absorb()
  }

  /** Reads what the browser did to the line the cursor is in. */
  private absorb(): void {
    const found = readSelection(this.element)
    const point = found && this.toPoint(found.focus)
    const line = point && this.state.doc.lines[point.line]
    const element = line && this.elements.get(line.id)
    const whole = this.state.doc.lines.every((each) => this.elements.get(each.id)?.isConnected)

    if (!point || !line || !element || !isText(line) || !whole) {
      // Deleted across lines, for instance. The lines still know better.
      if (!this.composing) {
        this.rebuild()
        this.select()
      }
      return
    }

    const text = readText(element, SIGNS).replace(/[\n\u200b]/g, ' ')
    const now = textOf(line.text).replaceAll('\n', ' ')
    if (text === now) {
      if (!this.composing) {
        this.shown.delete(element)
        this.render()
      }
      this.state = { ...this.state, range: caret(point.line, point.at) }
      return
    }
    if (this.composing) {
      // The elements stay as they are until the input method is done with them.
      const next = replaceText(this.state, point.line, text, point.at)
      const result = serialise(next.doc)
      if (!result.faithful) return
      this.state = { ...next, doc: result.doc, typing: this.state.typing }
      this.remember('type')
      this.emit(result.markdown)
      return
    }
    this.shown.delete(element)
    this.apply(replaceText(this.state, point.line, text, point.at), 'type')
  }

  private rebuild(): void {
    this.elements.clear()
    this.layout = ''
    this.render()
  }

  private readonly onCompositionStart = (): void => {
    this.readRange()
    // Several lines at once are more than an input method can replace.
    const { from, to } = edgesOf(this.state.range)
    if (from.line !== to.line) this.apply(deleteSelection(this.state), 'delete-selection')
    this.composing = true
  }

  private readonly onCompositionEnd = (): void => {
    this.absorb()
    this.composing = false
    this.native = false
    // Its last change can come right after this event, and Safari sends one more key.
    queueMicrotask(() => {
      if (this.composing || this.stop.signal.aborted) return
      for (const element of this.elements.values()) this.shown.delete(element)
      this.absorb()
      this.render()
      this.state = { ...this.state, typing: null }
      this.select()
      this.report()
    })
  }

  // --- clipboard -----------------------------------------------------------------------------------------

  private readonly onCopy = (event: ClipboardEvent): void => {
    this.readRange()
    const { state } = this
    const { head } = state.range
    if (!event.clipboardData || (isCollapsed(state.range) && isText(state.doc.lines[head.line]))) return
    event.preventDefault()

    const lines = sliceOf(state)
    clipboard = { id: `${Date.now()}`, lines }
    event.clipboardData.setData('text/html', `<div ${SLICE}="${clipboard.id}">${toHtml(lines)}</div>`)
    event.clipboardData.setData(
      'text/plain',
      lines.map((line) => (isText(line) ? line.text.map((cell) => (cell.char === BREAK ? '\n' : cell.char === OBJECT ? (cell.shows ?? '') : cell.char)).join('') : line.markdown)).join('\n'),
    )
    if (event.type !== 'cut') return
    this.apply(isCollapsed(state.range) ? removeLine(state, head.line) : deleteSelection(state), 'cut')
  }

  private readonly onPaste = (event: ClipboardEvent): void => {
    const data = event.clipboardData
    event.preventDefault()
    if (!data) return
    this.readRange()
    const text = data.getData('text/plain')
    const html = data.getData('text/html')

    // An address over words links the words.
    const address = text.trim()
    if (/^https?:\/\/\S+$/i.test(address)) {
      const spot = this.link()
      const { from, to } = edgesOf(this.state.range)
      if (spot && !spot.existing && from.line === to.line && from.at < to.at) return this.apply(setLink(this.state, spot, spot.text, address), 'paste')
      return this.apply(linkAddress(insertText(this.state, address)), 'paste')
    }

    const own = html && clipboard && html.includes(`${SLICE}="${clipboard.id}"`) ? clipboard.lines : null
    const lines = own ?? (html ? readHtml(html) : [])
    this.apply(insertLines(this.state, lines.length > 0 ? lines : readPlain(text)), 'paste')
  }
}

function parentOf(element: Element): Element | null {
  const root = element.getRootNode()
  return element.assignedSlot ?? element.parentElement ?? (root instanceof ShadowRoot ? root.host : null)
}

function sameContent(a: Node, b: Node): boolean {
  if (a.childNodes.length !== b.childNodes.length) return false
  return [...a.childNodes].every((child, index) => child.isEqualNode(b.childNodes[index]!))
}

/** Whole emoji and accented letters, not halves of them. */
function clusters(text: string): string[] {
  if (typeof Intl.Segmenter === 'undefined') return [...text]
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(({ segment }) => segment)
}

const stepBack = (line: Line, at: number): number => clusters(textOf(line.text.slice(0, at))).at(-1)!.length
const stepOn = (line: Line, at: number): number => clusters(textOf(line.text.slice(at)))[0]!.length
