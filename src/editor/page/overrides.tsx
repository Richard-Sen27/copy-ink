import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { isImageNode, isRemoteSrc } from '../../core/images.js'
import type { FieldValue } from '../../core/fields.js'
import { markdownNodes } from '../../rich/dom.js'
import { renderMarkdown } from '../../rich/markdown.js'
import type { Anchor } from '../anchors.js'

/**
 * Shows a value on the page in place of the one it was rendered with, in ways
 * that survive React rendering the same nodes again:
 *
 * - Text: only the data of the text node React made. React writes to it without
 *   looking, so whichever of us writes last wins and nothing breaks.
 * - Rich text: React's own children stay where they are, hidden, behind ours.
 *   Replacing them would make React fail on its next update. Ours come first
 *   and without a wrapper, so the site's rules about neighbours apply to them.
 * - Images: attributes, which React only touches when its own value changes.
 */
export interface Override {
  /** Undefined shows what the page was rendered with. */
  readonly value: FieldValue | undefined
  /** Shown while there is nothing to show, so there is something to click. */
  readonly placeholder: string
  readonly imageUrl: (src: string) => string | null
}

export const PREVIEW = 'data-ci-preview'
const IMAGE_ATTRIBUTES = ['src', 'srcset', 'sizes', 'alt', 'width', 'height'] as const

const isBlank = (value: unknown): boolean =>
  value === null || value === undefined || (typeof value === 'string' && value.trim() === '')

export function setAttribute(element: Element, name: string, value: string | null): void {
  if (value === null) {
    if (element.hasAttribute(name)) element.removeAttribute(name)
  } else if (element.getAttribute(name) !== value) element.setAttribute(name, value)
}

function writeText(element: Element, text: string): void {
  if (element.textContent === text) return
  const only = element.childNodes.length === 1 ? element.firstChild : null
  if (only instanceof Text) only.data = text
  else element.textContent = text
}

/** What a rich text looks like once rendered, for telling two apart. */
function markup(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '')
}

export function renderedMarkup(source: string): string {
  const scratch = document.createElement('div')
  const root = createRoot(scratch)
  flushSync(() => root.render(renderMarkdown(source)))
  const html = markup(scratch.innerHTML)
  root.unmount()
  return html
}

/** Bare text cannot be told from the site's own, so it gets an element. */
function marked(node: Node): HTMLElement {
  const element = node instanceof HTMLElement ? node : document.createElement('span')
  if (element !== node) element.append(node)
  element.setAttribute(PREVIEW, '')
  return element
}

export class ElementOverride {
  private text: string | null = null
  private wroteText: string | null = null
  private attributes: Map<string, string | null> | null = null
  private wroteImage: string | null = null
  private preview: readonly HTMLElement[] = []
  private wroteRich: string | null = null

  constructor(
    readonly element: HTMLElement,
    private anchor: Anchor,
  ) {}

  /** The page rendered this again: what is there now is its own. */
  invalidate(anchor: Anchor): void {
    this.anchor = anchor
    this.text = null
    this.wroteText = null
    if (this.wroteImage !== null) {
      this.wroteImage = null
      this.attributes = null
    }
  }

  /** What the page itself says, as text, or as HTML for rich text. */
  original(): string {
    if (this.anchor.kind === 'image') {
      return this.attributes ? (this.attributes.get('src') ?? '') : (this.element.getAttribute('src') ?? '')
    }
    if (this.anchor.kind === 'text') return this.text ?? this.element.textContent ?? ''

    if (this.text !== null) return this.text
    const copy = this.element.cloneNode(true) as HTMLElement
    for (const node of copy.querySelectorAll(`:scope > [${PREVIEW}]`)) node.remove()
    return markup(copy.innerHTML)
  }

  originalAlt(): string {
    return (this.attributes ? this.attributes.get('alt') : this.element.getAttribute('alt')) ?? ''
  }

  apply(override: Override): void {
    const { kind, empty } = this.anchor
    // Whatever is behind it, a formatted value is a line of text on the page.
    if (kind === 'text' || this.anchor.formatted) this.applyText(override)
    else if (kind === 'rich') this.applyRich(override)
    else if (kind === 'image') this.applyImage(override)
    else if (empty && this.element.style.display !== 'contents') this.holdPlace(override.placeholder)
  }

  restore(): void {
    this.applyRichPreview(null)
    for (const node of this.element.querySelectorAll(`:scope > [${PREVIEW}]`)) node.remove()
    if (this.attributes) this.writeAttributes(this.attributes)
    this.attributes = null
    this.wroteImage = null
    if (this.text !== null) writeText(this.element, this.text)
    this.text = null
    this.wroteText = null
    setAttribute(this.element, 'data-ci-placeholder', null)
    setAttribute(this.element, 'data-ci-removed', null)
  }

  private takeText(text: string): void {
    this.text ??= this.element.textContent ?? ''
    writeText(this.element, text)
    this.wroteText = text
  }

  private releaseText(): void {
    if (this.text !== null && this.wroteText !== null) writeText(this.element, this.text)
    this.text = null
    this.wroteText = null
  }

  /** In place of the technical name the server puts into an empty field. */
  private holdPlace(placeholder: string): void {
    this.takeText('')
    setAttribute(this.element, 'data-ci-placeholder', placeholder)
  }

  private applyText({ value, placeholder }: Override): void {
    if (value === undefined ? this.anchor.empty : isBlank(value)) {
      this.holdPlace(placeholder)
      return
    }
    setAttribute(this.element, 'data-ci-placeholder', null)
    if (value === undefined || typeof value === 'object') this.releaseText()
    else this.takeText(String(value))
  }

  private applyRich({ value, placeholder }: Override): void {
    const untouched = value === undefined || (value !== null && typeof value === 'object')
    // The server puts the bare name of an empty field here, and no element.
    const bare = this.anchor.empty || (this.text === null && this.element.childElementCount === 0)

    if (untouched ? bare : isBlank(value)) {
      this.applyRichPreview(null)
      if (bare || this.text !== null) this.takeText('')
      else setAttribute(this.element, 'data-ci-rich', '')
      setAttribute(this.element, 'data-ci-placeholder', placeholder)
      return
    }

    setAttribute(this.element, 'data-ci-placeholder', null)
    if (untouched) {
      this.applyRichPreview(null)
      this.releaseText()
      return
    }
    if (bare || this.text !== null) this.takeText('')
    this.applyRichPreview(String(value))
  }

  private applyRichPreview(source: string | null): void {
    setAttribute(this.element, 'data-ci-rich', source === null ? null : '')
    // The site may have emptied the element since.
    const intact = this.preview.every((node) => node.parentNode === this.element)
    if (source === this.wroteRich && intact) return

    for (const node of this.preview) node.remove()
    this.wroteRich = source
    this.preview = source === null ? [] : markdownNodes(source).map(marked)
    this.element.prepend(...this.preview)
  }

  private writeAttributes(attributes: ReadonlyMap<string, string | null>): void {
    for (const [name, value] of attributes) setAttribute(this.element, name, value)
  }

  private applyImage({ value, placeholder, imageUrl }: Override): void {
    const image = isImageNode(value) ? value : null
    const url = image ? imageUrl(image.src) : null

    if (!(this.element instanceof HTMLImageElement)) {
      this.takeText('')
      if (!image || url === null) {
        this.element.querySelector(`[${PREVIEW}]`)?.remove()
        setAttribute(this.element, 'data-ci-placeholder', placeholder)
        return
      }
      setAttribute(this.element, 'data-ci-placeholder', null)
      let preview = this.element.querySelector<HTMLImageElement>(`:scope > [${PREVIEW}]`)
      if (!preview) {
        preview = document.createElement('img')
        preview.setAttribute(PREVIEW, '')
        this.element.appendChild(preview)
      }
      setAttribute(preview, 'src', url)
      setAttribute(preview, 'alt', image.alt ?? '')
      return
    }

    setAttribute(this.element, 'data-ci-removed', value === null ? '' : null)
    if (!image || url === null) {
      if (this.attributes) this.writeAttributes(this.attributes)
      this.attributes = null
      this.wroteImage = null
      return
    }

    this.attributes ??= new Map(IMAGE_ATTRIBUTES.map((name) => [name, this.element.getAttribute(name)]))
    const samePicture = showsImage(this.attributes.get('src') ?? '', image.src)
    this.wroteImage = url
    this.writeAttributes(
      samePicture
        ? new Map([...this.attributes, ['alt', image.alt ?? '']])
        : new Map<string, string | null>([
            ['src', url],
            ['srcset', null],
            ['sizes', null],
            ['alt', image.alt ?? ''],
            ['width', image.width ? String(image.width) : null],
            ['height', image.height ? String(image.height) : null],
          ]),
    )
  }
}

/** Whether a rendered address, possibly through an optimiser, is this image. */
export function showsImage(rendered: string, src: string): boolean {
  if (src === '') return false
  try {
    const decoded = decodeURIComponent(rendered)
    if (isRemoteSrc(src) || src.startsWith('/')) return decoded.includes(src)
    return decoded.split(/[?&#]/).some((part) => part.endsWith(`/${src}`))
  } catch {
    return false
  }
}
