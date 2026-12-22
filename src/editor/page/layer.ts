import { labelFor, type FieldValue } from '../../core/fields.js'
import { isImageNode } from '../../core/images.js'
import { ANCHOR_SELECTOR, anchorId, readAnchor, type Anchor } from '../anchors.js'
import { isPassThroughClick, type EditorMode } from '../mode.js'
import type { EditorSession } from '../session/index.js'
import { ElementOverride, PREVIEW, renderedMarkup, setAttribute, showsImage } from './overrides.js'
import { EDITING_ATTRIBUTE, PAGE_CSS, STATE_ATTRIBUTES } from './styles.js'
import { words } from './words.js'

/** One field on the page. A list whose rows cannot share a wrapper has several elements. */
export interface PageField {
  readonly id: string
  readonly anchor: Anchor
  readonly elements: readonly HTMLElement[]
  readonly label: string
  /** True for a wrapper without a box of its own, which CSS cannot outline. */
  readonly boxless: boolean
  /** Which of the places showing it `elements` is limited to, see `spotsOf`. */
  readonly spot?: number
}

/**
 * The same field once for each place that shows it: a menu tends to be in the
 * header and the footer both. Rows of one list next to each other are one place.
 */
export function spotsOf(field: PageField): readonly PageField[] {
  const groups = new Map<Node | null, HTMLElement[]>()
  for (const element of field.elements) {
    const key = field.anchor.kind === 'list' ? element.parentElement : element
    groups.set(key, [...(groups.get(key) ?? []), element])
  }
  return [...groups.values()].map((elements, spot) => ({ ...field, elements, spot }))
}

export const spotKey = (field: PageField): string => `${field.id}#${field.spot ?? 0}`

export interface LayerState {
  readonly fields: ReadonlyMap<string, PageField>
  /** Fields whose published value is newer than what the site was built with. */
  readonly behind: number
  /** The list under the pointer, by its `spotKey`. */
  readonly hovered: string | null
}

export interface OpenRequest {
  readonly field: PageField
  /** The link or button the text sits in, which a click could have meant instead. */
  readonly control: HTMLElement | null
  /** Where in a rich text the click was, see `FieldInputProps.cursorAt`. */
  readonly cursorAt?: number
}

export interface PageLayerOptions {
  /** Our own element, whose insides are none of the page's business. */
  readonly host: HTMLElement
  readonly session: EditorSession
  readonly onOpen: (request: OpenRequest) => void
  readonly onLocked: () => void
}

type CaretDocument = Document & {
  caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  caretRangeFromPoint?: (x: number, y: number) => Range | null
}

/** Counts the letters of a rich text in front of the pointer. */
function lettersBefore({ clientX: x, clientY: y, target }: MouseEvent): number | undefined {
  const page = document as CaretDocument
  const position = page.caretPositionFromPoint?.(x, y)
  const range = position ? null : page.caretRangeFromPoint?.(x, y)
  const node = position?.offsetNode ?? range?.startContainer
  const anchor = (target as Element).closest(ANCHOR_SELECTOR)
  if (!node || !anchor?.contains(node)) return undefined

  let count = 0
  const letters = (text: string): number => text.replace(/\s/g, '').length
  const texts = document.createTreeWalker(anchor, NodeFilter.SHOW_TEXT)
  while (texts.nextNode()) {
    const text = texts.currentNode as Text
    if (text === node) return count + letters(text.data.slice(0, position?.offset ?? range?.startOffset))
    if (node.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING) return count
    count += letters(text.data)
  }
  return count
}

const CONTROLS = 'a[href], button, summary, label, [role="button"]:not([data-copy-field])'
const WATCHED = ['src', 'srcset', 'alt', 'data-copy-field', 'data-copy-scope', 'data-copy-locale', 'data-copy-empty', 'data-copy-formatted']

interface Entry {
  readonly override: ElementOverride
  /** Attributes this layer added, so exactly those can be taken away again. */
  readonly added: Set<string>
  compared: { readonly value: FieldValue; readonly newer: boolean } | null
}

/** Where a field is on screen, however many elements it has. */
export function rectOf(field: PageField): DOMRect | null {
  let result: { top: number; left: number; right: number; bottom: number } | null = null

  for (const element of field.elements) {
    if (!element.isConnected) continue
    let rect: DOMRect
    if (field.boxless) {
      const range = document.createRange()
      range.selectNodeContents(element)
      rect = range.getBoundingClientRect()
    } else rect = element.getBoundingClientRect()

    if (rect.width === 0 && rect.height === 0) continue
    result = result
      ? {
          top: Math.min(result.top, rect.top),
          left: Math.min(result.left, rect.left),
          right: Math.max(result.right, rect.right),
          bottom: Math.max(result.bottom, rect.bottom),
        }
      : rect
  }

  return result && new DOMRect(result.left, result.top, result.right - result.left, result.bottom - result.top)
}

/**
 * Where a visitor can see the field right now, or null for one tucked away, as
 * in a closed menu. One that only has to be scrolled to is not hidden.
 */
export function visibleRectOf(field: PageField): { rect: DOMRect | null; scrolledAway: boolean } {
  const hidden = { rect: null, scrolledAway: false }
  const whole = rectOf(field)
  const content = field.elements.map((element) => (field.boxless ? element.firstElementChild : element)).find(Boolean)
  if (!whole) return hidden
  // Text alone in a list, which has no element to ask.
  const start = content ?? field.elements[0]?.parentElement
  if (!start) return hidden
  if (start.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false) return hidden

  let { left, top, right, bottom } = whole
  let scrolledAway = false
  // Boxes without a position do not clip what is positioned past them.
  let position = getComputedStyle(start).position

  for (let box = start.parentElement; box && box !== document.body; box = box.parentElement) {
    if (position === 'fixed') break
    const style = getComputedStyle(box)
    if (style.display === 'contents' || (position === 'absolute' && style.position === 'static')) continue
    position = style.position
    const overflow = style.overflowX + style.overflowY
    if (!/hidden|clip|auto|scroll/.test(overflow)) continue

    const clip = box.getBoundingClientRect()
    const next = {
      left: Math.max(left, clip.left),
      top: Math.max(top, clip.top),
      right: Math.min(right, clip.right),
      bottom: Math.min(bottom, clip.bottom),
    }
    if (next.right > next.left && next.bottom > next.top) {
      ;({ left, top, right, bottom } = next)
      continue
    }
    const scrolls = /auto|scroll/.test(overflow) && clip.width > 0 && clip.height > 0
    if (!scrolls) return hidden
    scrolledAway = true
  }

  // Beside the page, where no scrolling leads: a drawer waiting to slide in.
  if (!scrolledAway && (right <= 0 || left >= Math.max(innerWidth, document.documentElement.clientWidth))) return hidden
  return { rect: new DOMRect(left, top, right - left, bottom - top), scrolledAway }
}

/**
 * Everything the editor does to the host page: finds its fields, makes them
 * reachable, and shows pending values in them. React keeps owning the nodes and
 * may render them again at any time; this looks again whenever it does.
 */
export class PageLayer {
  private readonly entries = new Map<HTMLElement, Entry>()
  private readonly listeners = new Set<() => void>()
  private readonly observer: MutationObserver
  private readonly images = new Map<string, 'loading' | 'ready' | 'missing'>()
  private readonly markups = new Map<string, string>()
  private readonly unsubscribe: () => void
  private sheet: CSSStyleSheet | HTMLStyleElement | null = null
  private state: LayerState = { fields: new Map(), behind: 0, hovered: null }
  private mode: EditorMode = 'view'
  private active: string | null = null
  private covered: HTMLElement | null = null
  private frame = 0
  private following = false

  constructor(private readonly options: PageLayerOptions) {
    this.adoptCss()
    this.observer = new MutationObserver((records) => this.onMutations(records))
    this.observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: WATCHED,
    })
    this.unsubscribe = options.session.subscribe(() => this.schedule())
    // On the window, so that no handler of the site hears of the click first.
    window.addEventListener('click', this.onClick, true)
    window.addEventListener('keydown', this.onKeyDown, true)
    window.addEventListener('pointerover', this.onPointerOver, { capture: true, passive: true })
    // Moving about under one stretched link is not entering anything.
    window.addEventListener('pointermove', this.onPointerOver, { capture: true, passive: true })
    this.schedule()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = (): LayerState => this.state

  setMode(mode: EditorMode): void {
    if (mode === this.mode) return
    this.mode = mode
    setAttribute(document.documentElement, EDITING_ATTRIBUTE, mode === 'edit' ? '' : null)
    if (mode === 'view') {
      this.setCovered(null)
      this.update({ hovered: null })
    }
    this.schedule()
  }

  setActive(id: string | null): void {
    this.active = id
    this.schedule()
  }

  /** Does what the site meant a click on this to do. */
  follow(control: HTMLElement): void {
    this.following = true
    try {
      control.click()
    } finally {
      this.following = false
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.frame)
    this.unsubscribe()
    this.observer.disconnect()
    window.removeEventListener('click', this.onClick, true)
    window.removeEventListener('keydown', this.onKeyDown, true)
    window.removeEventListener('pointerover', this.onPointerOver, { capture: true })
    window.removeEventListener('pointermove', this.onPointerOver, { capture: true })
    this.setCovered(null)

    for (const [element, entry] of this.entries) this.release(element, entry)
    this.entries.clear()
    document.documentElement.removeAttribute(EDITING_ATTRIBUTE)

    const { sheet } = this
    if (sheet instanceof HTMLStyleElement) sheet.remove()
    else document.adoptedStyleSheets = document.adoptedStyleSheets.filter((entry) => entry !== sheet)
    this.listeners.clear()
  }

  // --- noticing ------------------------------------------------------------------

  private onMutations(records: readonly MutationRecord[]): void {
    let relevant = false

    for (const record of records) {
      const element = record.target instanceof Element ? record.target : record.target.parentElement
      if (!element || this.options.host.contains(element) || element.closest(`[${PREVIEW}]`)) continue

      const anchor = element.closest<HTMLElement>(ANCHOR_SELECTOR)
      if (anchor) {
        relevant = true
        const entry = this.entries.get(anchor)
        const read = readAnchor(anchor)
        if (entry && read) {
          entry.override.invalidate(read)
          entry.compared = null
        }
        continue
      }

      if (record.type !== 'childList' || relevant) continue
      relevant = [...record.addedNodes, ...record.removedNodes].some(
        (node) => node instanceof Element && (node.matches(ANCHOR_SELECTOR) || node.querySelector(ANCHOR_SELECTOR) !== null),
      )
    }

    if (relevant) this.schedule()
  }

  private schedule(): void {
    if (this.frame !== 0) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      this.sync()
    })
  }

  private update(patch: Partial<LayerState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  // --- showing --------------------------------------------------------------------

  /** Runs at most once a frame, and only writes what is not there already. */
  sync(): void {
    // What React did up to now has to be seen before anything is written over it.
    this.onMutations(this.observer.takeRecords())

    const { host, session } = this.options
    const fields = new Map<string, PageField & { elements: HTMLElement[] }>()
    let behind = 0

    for (const element of document.querySelectorAll<HTMLElement>(ANCHOR_SELECTOR)) {
      const anchor = host.contains(element) ? null : readAnchor(element)
      if (!anchor) continue

      const id = anchorId(anchor)
      const known = fields.get(id)
      if (known && anchor.kind === 'list') {
        known.elements.push(element)
        continue
      }

      // The same field twice on a page, in a header and a footer, is two places
      // to click but one thing to edit.
      const info = session.fieldInfo(anchor.scope, anchor.locale, anchor.field)
      const label = info?.label ?? labelFor(anchor.field)
      const boxless = anchor.kind === 'list' && element.style.display === 'contents'
      if (known) known.elements.push(element)
      else fields.set(id, { id, anchor, elements: [element], label, boxless })
    }

    for (const field of fields.values()) {
      const { scope, locale, field: name } = field.anchor
      const dirty = session.isChanged(scope, locale, name)
      let newer = false

      const stops = new Set(spotsOf(field).map(({ elements }) => elements[0]))
      field.elements.forEach((element) => {
        const entry = this.entryFor(element)
        const { value, isNewer } = this.valueFor(entry, readAnchor(element)!, dirty)
        newer ||= isNewer

        entry.override.apply({
          value,
          placeholder: words.placeholder(field.label),
          imageUrl: session.fieldContext(scope, locale).imageUrl,
        })
        setAttribute(element, 'data-ci-dirty', dirty ? '' : null)
        setAttribute(element, 'data-ci-active', this.active === field.id ? '' : null)
        // Rows of one list are one stop, not one each.
        this.makeReachable(element, entry, field, stops.has(element))
      })
      if (newer) behind += 1
    }

    for (const [element, entry] of this.entries) {
      if (element.isConnected && element.matches(ANCHOR_SELECTOR)) continue
      this.entries.delete(element)
      if (element.isConnected) this.release(element, entry)
    }

    // These were ours. Seeing them again would never end.
    this.observer.takeRecords()
    this.update({ fields, behind })
  }

  private entryFor(element: HTMLElement): Entry {
    let entry = this.entries.get(element)
    if (!entry) {
      entry = { override: new ElementOverride(element, readAnchor(element)!), added: new Set(), compared: null }
      this.entries.set(element, entry)
    }
    return entry
  }

  /**
   * Only the server knows how the site words this value, so all that can be told
   * is whether there is one: never the raw value in place of `1. Mai 2026`, nor a
   * difference where the two merely look unlike.
   */
  private formattedValueFor(anchor: Anchor, dirty: boolean): { value: FieldValue | undefined; isNewer: boolean } {
    const { session } = this.options
    const { scope, locale, field } = anchor
    const info = session.fieldInfo(scope, locale, field)
    if (!dirty && !info) return { value: undefined, isNewer: false }

    const now = session.valueOf(scope, locale, field, info?.value ?? null)
    const blank = now === null || (typeof now === 'string' && now.trim() === '') || (Array.isArray(now) && now.length === 0)
    return { value: blank ? null : undefined, isNewer: !dirty && blank !== anchor.empty }
  }

  private valueFor(entry: Entry, anchor: Anchor, dirty: boolean): { value: FieldValue | undefined; isNewer: boolean } {
    const { session } = this.options
    const { scope, locale, field, kind } = anchor
    if (anchor.formatted) return this.formattedValueFor(anchor, dirty)
    if (dirty) return { value: session.latestValue(scope, locale, field), isNewer: false }
    // Only the server can render a list, so there is nothing to compare or show.
    if (kind === 'list') return { value: undefined, isNewer: false }

    const info = session.fieldInfo(scope, locale, field)
    if (!info) return { value: session.latestValue(scope, locale, field), isNewer: false }

    if (!entry.compared || entry.compared.value !== info.value) {
      entry.compared = { value: info.value, newer: this.isNewer(entry.override, anchor, info.value) }
    }
    const { newer } = entry.compared
    if (!newer) return { value: undefined, isNewer: false }

    // A published image may not be on the server yet. The old one is better
    // than a broken one.
    if (kind === 'image' && isImageNode(info.value)) {
      const url = session.fieldContext(scope, locale).imageUrl(info.value.src)
      if (url === null || !this.isLoadable(url)) return { value: undefined, isNewer: true }
    }
    return { value: info.value, isNewer: true }
  }

  private isNewer(override: ElementOverride, anchor: Anchor, value: FieldValue): boolean {
    const blank = value === null || (typeof value === 'string' && value.trim() === '')
    if (blank || anchor.empty) return blank !== anchor.empty && !(blank && anchor.kind !== 'image' && override.original().trim() === '')

    switch (anchor.kind) {
      case 'text':
        return typeof value !== 'object' && String(value).replace(/\r\n?/g, '\n') !== override.original()
      case 'rich':
        return typeof value === 'string' && this.markupOf(value) !== override.original()
      case 'image':
        return isImageNode(value) && (!showsImage(override.original(), value.src) || (value.alt ?? '') !== override.originalAlt())
      default:
        return false
    }
  }

  private markupOf(source: string): string {
    let html = this.markups.get(source)
    if (html === undefined) {
      html = renderedMarkup(source)
      this.markups.set(source, html)
    }
    return html
  }

  private isLoadable(url: string): boolean {
    if (url.startsWith('data:')) return true
    const known = this.images.get(url)
    if (known === undefined) {
      this.images.set(url, 'loading')
      const probe = new Image()
      probe.onload = () => {
        this.images.set(url, 'ready')
        this.schedule()
      }
      probe.onerror = () => void this.images.set(url, 'missing')
      probe.src = url
    }
    return known === 'ready'
  }

  private makeReachable(element: HTMLElement, entry: Entry, field: PageField, stop: boolean): void {
    const { kind, locked } = field.anchor
    const wanted = new Map<string, string>()

    if (this.mode === 'edit' && stop && !locked && !field.boxless) {
      wanted.set('tabindex', '0')
      if (kind === 'text' || kind === 'image' || field.anchor.formatted) {
        const content = kind === 'image' ? element.getAttribute('alt') : element.textContent
        const text = (content ?? '').replace(/\s+/g, ' ').trim()
        wanted.set('role', 'button')
        wanted.set('aria-label', words.edit(field.label, text.length > 80 ? `${text.slice(0, 80)}…` : text))
      } else if (kind === 'rich') {
        // A button would hide the headings and links inside from a screen reader.
        wanted.set('role', 'group')
        wanted.set('aria-label', words.edit(field.label, ''))
      }
    }

    for (const name of entry.added) {
      if (wanted.has(name)) continue
      element.removeAttribute(name)
      entry.added.delete(name)
    }
    for (const [name, value] of wanted) {
      if (!entry.added.has(name) && element.hasAttribute(name)) continue
      entry.added.add(name)
      setAttribute(element, name, value)
    }
  }

  private release(element: HTMLElement, entry: Entry): void {
    entry.override.restore()
    for (const name of [...entry.added, ...STATE_ATTRIBUTES]) element.removeAttribute(name)
  }

  // --- clicking -------------------------------------------------------------------------

  private fieldAt(target: EventTarget | null): PageField | null {
    const element = target instanceof Element ? target.closest<HTMLElement>(ANCHOR_SELECTOR) : null
    const anchor = element ? readAnchor(element) : null
    const field = anchor ? this.state.fields.get(anchorId(anchor)) : null
    return (field && spotsOf(field).find(({ elements }) => elements.includes(element!))) ?? null
  }

  /**
   * What the pointer is on. Cards are often one big link: the title's, stretched
   * over the picture and the date, which then never hear of a click. Looks below
   * links and buttons only, so a dialog still covers what is behind it.
   */
  private elementUnder(event: MouseEvent): Element | null {
    const target = event.target instanceof Element ? event.target : null
    const control = target?.closest(CONTROLS)
    if (!target || !control || target.closest(ANCHOR_SELECTOR)) return target

    const below = document.elementsFromPoint?.(event.clientX, event.clientY).find((element) => !control.contains(element))
    return below?.closest(ANCHOR_SELECTOR) && !below.contains(control) ? below : target
  }

  private readonly onClick = (event: MouseEvent): void => {
    if (this.mode !== 'edit' || this.following || isPassThroughClick(event)) return
    const target = event.target
    if (!(target instanceof Element) || this.options.host.contains(target)) return

    const field = this.fieldAt(this.elementUnder(event))
    if (!field) return
    const control = target.closest<HTMLElement>(CONTROLS)

    if (field.anchor.locked) {
      if (!control) this.options.onLocked()
      return
    }

    event.preventDefault()
    event.stopPropagation()
    this.options.onOpen({ field, control, cursorAt: field.anchor.kind === 'rich' ? lettersBefore(event) : undefined })
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.mode !== 'edit' || event.isComposing || (event.key !== 'Enter' && event.key !== ' ')) return
    const { target } = event
    // Only the field itself: Enter on a link inside it follows the link.
    if (!(target instanceof HTMLElement) || !this.entries.get(target)?.added.has('tabindex')) return
    const field = this.fieldAt(target)
    if (!field) return

    event.preventDefault()
    event.stopPropagation()
    this.options.onOpen({ field, control: null })
  }

  private readonly onPointerOver = (event: PointerEvent): void => {
    if (this.mode !== 'edit' || event.pointerType === 'touch') return
    if (event.target === this.options.host) return
    const under = this.elementUnder(event)
    // The browser gives `:hover` to the link on top, and not to what is below it.
    this.setCovered(under === event.target ? null : (under?.closest<HTMLElement>(ANCHOR_SELECTOR) ?? null))

    const field = this.fieldAt(under)
    const hovered = field?.boxless && !field.anchor.locked ? spotKey(field) : null
    if (hovered !== this.state.hovered) this.update({ hovered })
  }

  private setCovered(element: HTMLElement | null): void {
    if (element === this.covered) return
    this.covered?.removeAttribute('data-ci-hover')
    this.covered = element
    element?.setAttribute('data-ci-hover', '')
  }

  private adoptCss(): void {
    try {
      const sheet = new CSSStyleSheet()
      sheet.replaceSync(PAGE_CSS)
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
      this.sheet = sheet
    } catch {
      const style = document.createElement('style')
      style.textContent = PAGE_CSS
      document.head.appendChild(style)
      this.sheet = style
    }
  }
}
